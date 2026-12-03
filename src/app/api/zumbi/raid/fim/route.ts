import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { audit, rateLimit } from "@/lib/security";
import {
  CHEFES,
  calcularPoder,
  estadoDaConta,
  jogadorLogado,
  json,
  lerCorpo,
  limparArma,
  perfilSchema,
  sortearReliquias,
  visualPermitido,
} from "@/lib/zumbi";

const n = (max: number) => z.number().int().min(0).max(max).catch(0);
const schema = z.object({
  token: z.uuid(),
  extraido: z.boolean().catch(false),
  modo: z.string().max(20).catch("raid"),
  onda: n(1000),
  abates: n(100_000),
  headshots: n(100_000),
  chefes: z.array(z.string().max(20)).max(50).catch([]),
  tempo: z.number().min(0).max(60 * 60 * 6).catch(0),
  perfil: perfilSchema.optional().catch(undefined),
});

const MAX_RAID_HORAS = 4;

/**
 * Fim de raid. O jogo roda no navegador, então os números são limitados pelo
 * tempo real que passou desde o bilhete de início (ninguém mata 500 zumbis em
 * 30 segundos) e cada bilhete só vale uma vez. As relíquias são sorteadas aqui.
 */
export async function POST(req: Request) {
  const eu = await jogadorLogado();
  if (!eu) return json({ erro: "entre na sua conta" }, 401);
  if (!(await rateLimit(`zumbi:fim:${eu.id}`, 40, 60 * 60))) return json({ erro: "devagar" }, 429);

  const parsed = schema.safeParse(await lerCorpo(req));
  if (!parsed.success) return json({ erro: "dados inválidos" }, 400);
  const r = parsed.data;

  const db = createServiceClient();
  // Fecha o bilhete de forma atômica: só a primeira chamada passa.
  const { data: raid } = await db
    .from("zz_raids")
    .update({ finished_at: new Date().toISOString() })
    .eq("id", r.token)
    .eq("user_id", eu.id)
    .is("finished_at", null)
    .gt("started_at", new Date(Date.now() - MAX_RAID_HORAS * 3600_000).toISOString())
    .select("id, modo, started_at")
    .maybeSingle();
  if (!raid) return json({ erro: "raid não encontrada ou já enviada" }, 409);

  const passou = (Date.now() - new Date(raid.started_at).getTime()) / 1000;
  // Limites do que é humanamente possível no tempo que passou.
  const limites = {
    abates: Math.ceil(passou * 3) + 10,
    onda: Math.ceil(passou / 12) + 2,
    chefes: Math.floor(passou / 45) + 1,
  };
  const chefes = r.chefes.filter((c): c is (typeof CHEFES)[number] => (CHEFES as readonly string[]).includes(c)).slice(0, limites.chefes);
  const abates = Math.min(r.abates, limites.abates);
  const onda = Math.min(r.onda, limites.onda);
  const extraido = r.extraido && passou >= 20;
  const suspeito = r.abates > limites.abates || r.onda > limites.onda || r.chefes.length > limites.chefes + 2 || r.tempo > passou + 30;
  if (suspeito) {
    await audit("zumbi.raid_suspeita", { actor: eu.id, target: raid.id, meta: { passou: Math.round(passou), abates: r.abates, onda: r.onda, chefes: r.chefes.length, tempo: r.tempo } });
  }

  await db
    .from("zz_raids")
    .update({ resultado: { extraido, onda, abates, chefes, headshots: Math.min(r.headshots, abates), tempo: Math.min(r.tempo, passou), suspeito } })
    .eq("id", raid.id);

  const { data: atual } = await db.from("zz_players").select("*").eq("user_id", eu.id).maybeSingle();
  const perfil = r.perfil;
  const sobrevivencia = raid.modo === "sobrevivencia";
  const linha = {
    nivel: perfil?.nivel ?? atual?.nivel ?? 1,
    conquistas: perfil?.conquistas ?? atual?.conquistas ?? 0,
    primaria: perfil ? limparArma(perfil.primaria) : (atual?.primaria ?? null),
    secundaria: perfil ? limparArma(perfil.secundaria) : (atual?.secundaria ?? null),
    abates: (atual?.abates ?? 0) + abates,
    extracoes: (atual?.extracoes ?? 0) + (extraido ? 1 : 0),
    chefes: (atual?.chefes ?? 0) + chefes.length,
    melhor_sobrevivencia: Math.max(atual?.melhor_sobrevivencia ?? 0, sobrevivencia ? onda : 0),
  };
  const poder = calcularPoder(linha);
  const visual = perfil ? await visualPermitido(eu.id, linha.nivel, perfil.visual) : (atual?.visual ?? {});

  const { error } = await db.from("zz_players").upsert({
    user_id: eu.id,
    ...linha,
    visual,
    raids: (atual?.raids ?? 0) + 1,
    melhor_onda: Math.max(atual?.melhor_onda ?? 0, onda),
    poder,
    updated_at: new Date().toISOString(),
  });
  if (error) return json({ erro: "não foi possível salvar" }, 500);

  // Relíquia só para quem sai vivo (na Sobrevivência, que sempre acaba em morte, vale assim mesmo).
  const reliquias = extraido || sobrevivencia ? await sortearReliquias(eu.id, chefes) : [];
  if (reliquias.length) await audit("zumbi.reliquia", { actor: eu.id, target: raid.id, meta: { reliquias } });

  const { data: rank } = await (await createClient()).rpc("zz_my_rank");
  const pos = (rank as { pos: number }[] | null)?.[0]?.pos ?? null;
  const conta = await estadoDaConta(eu.id);
  return json({ ok: true, poder, pos, reliquias, ...conta });
}
