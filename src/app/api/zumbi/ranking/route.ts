import { createClient } from "@/lib/supabase/server";
import { clientIp, rateLimit } from "@/lib/security";
import { json } from "@/lib/zumbi";

type Linha = { pos: number; username: string; nivel: number; extracoes: number; chefes: number; melhor_onda: number; poder: number };
type Semana = { pos: number; username: string; pontos: number; abates: number; extracoes: number; chefes: number; melhor_onda: number; raids: number };
const ORDENS = ["pontos", "abates", "chefes", "onda"];

/**
 * Ranking (público, só com o @).
 * ?periodo=semana&ordem=pontos|abates|chefes|onda → temporada da semana (zera segunda 00:00).
 */
export async function GET(req: Request) {
  if (!(await rateLimit(`zumbi:rank:${await clientIp()}`, 40, 60))) return json({ erro: "devagar" }, 429);
  const url = new URL(req.url);
  const semana = url.searchParams.get("periodo") === "semana";
  const ordemPedida = url.searchParams.get("ordem") ?? "pontos";
  const ordem = ORDENS.includes(ordemPedida) ? ordemPedida : "pontos";

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  let username: string | null = null;
  if (userData.user) {
    const { data: p } = await supabase.from("mc_profiles").select("username").eq("id", userData.user.id).maybeSingle();
    username = p?.username ?? null;
  }

  if (semana) {
    const { data } = await supabase.rpc("zz_ranking_semana", { p_ordem: ordem, p_limit: 200 });
    const todos = ((data as Semana[] | null) ?? []).map((l) => ({
      pos: Number(l.pos), username: l.username, pontos: l.pontos, abates: l.abates,
      extracoes: l.extracoes, chefes: l.chefes, melhorOnda: l.melhor_onda, raids: l.raids,
    }));
    const meu = username ? todos.find((l) => l.username === username) : undefined;
    return json({ periodo: "semana", ordem, fim: fimDaSemana(), itens: todos.slice(0, 50), eu: meu ?? null });
  }

  const { data: lista } = await supabase.rpc("zz_ranking", { p_limit: 100 });
  let eu: { pos: number; poder: number } | null = null;
  if (userData.user) {
    const { data } = await supabase.rpc("zz_my_rank");
    const linha = (data as { pos: number; poder: number }[] | null)?.[0];
    if (linha) eu = { pos: Number(linha.pos), poder: linha.poder };
  }
  const itens = ((lista as Linha[] | null) ?? []).map((l) => ({
    pos: Number(l.pos), username: l.username, nivel: l.nivel, extracoes: l.extracoes,
    chefes: l.chefes, melhorOnda: l.melhor_onda, poder: l.poder,
  }));
  return json({ periodo: "geral", itens, eu });
}

/** Próxima segunda-feira 00:00 em Brasília (UTC-3), em ISO. */
function fimDaSemana(): string {
  const agora = new Date(Date.now() - 3 * 3600_000);
  const dia = agora.getUTCDay(); // 0 = domingo
  const faltam = ((8 - dia) % 7) || 7;
  const seg = Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate() + faltam);
  return new Date(seg + 3 * 3600_000).toISOString();
}
