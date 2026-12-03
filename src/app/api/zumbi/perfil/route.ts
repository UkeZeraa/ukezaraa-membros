import { createServiceClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security";
import { calcularPoder, jogadorLogado, json, lerCorpo, limparArma, perfilSchema, visualPermitido } from "@/lib/zumbi";

/** Atualiza nível, melhores armas e visual do jogador (aparecem no ranking). */
export async function POST(req: Request) {
  const eu = await jogadorLogado();
  if (!eu) return json({ erro: "entre na sua conta" }, 401);
  if (!(await rateLimit(`zumbi:perfil:${eu.id}`, 20, 60))) return json({ erro: "devagar" }, 429);

  const parsed = perfilSchema.safeParse(await lerCorpo(req));
  if (!parsed.success) return json({ erro: "dados inválidos" }, 400);
  const p = parsed.data;

  const db = createServiceClient();
  const { data: atual } = await db.from("zz_players").select("*").eq("user_id", eu.id).maybeSingle();
  const visual = await visualPermitido(eu.id, p.nivel, p.visual);
  const linha = {
    nivel: p.nivel,
    conquistas: p.conquistas,
    primaria: limparArma(p.primaria),
    secundaria: limparArma(p.secundaria),
    abates: atual?.abates ?? 0,
    extracoes: atual?.extracoes ?? 0,
    chefes: atual?.chefes ?? 0,
    melhor_sobrevivencia: atual?.melhor_sobrevivencia ?? 0,
  };
  const poder = calcularPoder(linha);
  const { error } = await db.from("zz_players").upsert({
    user_id: eu.id,
    nivel: linha.nivel,
    conquistas: linha.conquistas,
    primaria: linha.primaria,
    secundaria: linha.secundaria,
    visual,
    poder,
    updated_at: new Date().toISOString(),
  });
  if (error) return json({ erro: "não foi possível salvar" }, 500);
  return json({ ok: true, poder });
}
