import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { audit, rateLimit } from "@/lib/security";
import { calcularPoder, jogadorLogado, json, lerCorpo, resumoDoSave, visualPermitido, vitrineDoSave } from "@/lib/zumbi";

const MAX_BYTES = 150_000;

/** Baixa o progresso guardado na conta. */
export async function GET() {
  const eu = await jogadorLogado();
  if (!eu) return json({ erro: "entre na sua conta" }, 401);
  if (!(await rateLimit(`zumbi:save:get:${eu.id}`, 30, 60))) return json({ erro: "devagar" }, 429);

  // RLS: o membro só enxerga o próprio save.
  const supabase = await createClient();
  const { data } = await supabase.from("zz_saves").select("dados, versao, updated_at").eq("user_id", eu.id).maybeSingle();
  if (!data) return json({ save: null, versao: 0 });
  return json({ save: data.dados, versao: data.versao, atualizado: data.updated_at, resumo: vitrineDoSave(data.dados) });
}

const schema = z.object({
  base: z.number().int().min(0).max(1e9),
  dados: z.record(z.string(), z.unknown()),
});

/**
 * Guarda o progresso. "base" é a versão que o aparelho conhece: se outro aparelho
 * gravou depois, nada é sobrescrito e o jogo pergunta qual progresso manter.
 */
export async function POST(req: Request) {
  const eu = await jogadorLogado();
  if (!eu) return json({ erro: "entre na sua conta" }, 401);
  if (!(await rateLimit(`zumbi:save:post:${eu.id}`, 30, 60))) return json({ erro: "devagar" }, 429);

  const corpo = await lerCorpo(req, MAX_BYTES + 200);
  const parsed = schema.safeParse(corpo);
  if (!parsed.success) return json({ erro: "save inválido ou grande demais" }, 400);
  const resumo = resumoDoSave(parsed.data.dados);
  if (!resumo) return json({ erro: "save inválido" }, 400);
  const tamanho = JSON.stringify(parsed.data.dados).length;
  if (tamanho > MAX_BYTES) return json({ erro: "save grande demais" }, 413);

  const db = createServiceClient();
  const { data: versao, error } = await db.rpc("zz_gravar_save", {
    p_user: eu.id,
    p_dados: parsed.data.dados,
    p_base: parsed.data.base,
    p_tamanho: tamanho,
  });
  if (error || typeof versao !== "number") return json({ erro: "não foi possível salvar" }, 500);
  if (versao <= 0) {
    const { data: atual } = await db.from("zz_saves").select("dados, versao, updated_at").eq("user_id", eu.id).maybeSingle();
    return json({ conflito: true, versao: atual?.versao ?? 0, atualizado: atual?.updated_at, resumo: atual ? vitrineDoSave(atual.dados) : null }, 409);
  }

  // O ranking passa a usar o nível, as armas e o visual do save guardado na conta.
  const { data: jogador } = await db.from("zz_players").select("*").eq("user_id", eu.id).maybeSingle();
  const visual = await visualPermitido(eu.id, resumo.nivel, resumo.visual);
  const linha = {
    nivel: resumo.nivel,
    conquistas: resumo.conquistas,
    primaria: resumo.primaria,
    secundaria: resumo.secundaria,
    abates: jogador?.abates ?? 0,
    extracoes: jogador?.extracoes ?? 0,
    chefes: jogador?.chefes ?? 0,
    melhor_sobrevivencia: jogador?.melhor_sobrevivencia ?? 0,
  };
  await db.from("zz_players").upsert({
    user_id: eu.id,
    nivel: linha.nivel,
    conquistas: linha.conquistas,
    primaria: linha.primaria,
    secundaria: linha.secundaria,
    visual,
    poder: calcularPoder(linha),
    updated_at: new Date().toISOString(),
  });
  if (versao === 1) await audit("zumbi.save_criado", { actor: eu.id, meta: { tamanho } });
  return json({ ok: true, versao });
}
