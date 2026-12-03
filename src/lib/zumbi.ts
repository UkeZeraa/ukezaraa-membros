import "server-only";
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";

/**
 * Regras do Apocalipse Z no servidor: limites do que o jogo pode informar,
 * cálculo do poder e sorteio das relíquias. O jogo roda no navegador, então
 * nada que ele manda é confiável: aqui tudo é conferido e limitado.
 */

export const MOEDA = { nome: "Cérebros", singular: "Cérebro", icone: "🧠" };
export const COMPRAR_URL = "/membros/jogos/zumbi/cerebros";
export const JOGO_URL = "/zumbi/index.html";
export const ENTRAR_URL = `/entrar?next=${encodeURIComponent(JOGO_URL)}`;

/** Chance de cada chefe derrotado soltar uma relíquia (0,6%). */
export const CHANCE_RELIQUIA = 0.006;
export const CHEFES = ["acougueiro", "chefe", "colosso", "rainha"] as const;
const PODER_TIER = [20, 60, 150, 350, 800, 1800];

const TIPOS_ARMA = ["pistola", "submetralhadora", "fuzil", "escopeta", "sniper", "lancachamas", "lancagranadas", "besta", "metralhadora"] as const;
const idCos = z.string().regex(/^[a-z0-9_]{2,40}$/).nullable().optional();

const armaSchema = z
  .object({
    tipo: z.enum(TIPOS_ARMA),
    tier: z.number().int().min(0).max(5),
    maestria: z.number().int().min(1).max(10).catch(1),
    nome: z.string().max(60).catch(""),
  })
  .nullable()
  .catch(null);

export const perfilSchema = z.object({
  nivel: z.number().int().min(1).max(999),
  conquistas: z.number().int().min(0).max(200).catch(0),
  primaria: armaSchema,
  secundaria: armaSchema,
  visual: z
    .object({ roupa: idCos, cabeca: idCos, maos: idCos, costas: idCos })
    .partial()
    .catch({}),
});
export type Perfil = z.infer<typeof perfilSchema>;
type Arma = z.infer<typeof armaSchema>;

export function poderArma(a: Arma): number {
  if (!a) return 0;
  return Math.round(PODER_TIER[a.tier] * (1 + 0.06 * (a.maestria - 1)));
}

export type Jogador = {
  nivel: number;
  conquistas: number;
  primaria: Arma;
  secundaria: Arma;
  abates: number;
  extracoes: number;
  chefes: number;
  melhor_sobrevivencia: number;
};

/** Mesma fórmula do jogo (dados.js → poderDe), mas com os contadores do servidor. */
export function calcularPoder(j: Jogador): number {
  return Math.round(
    j.nivel * 100 +
      poderArma(j.primaria) +
      poderArma(j.secundaria) +
      j.abates * 0.3 +
      j.extracoes * 25 +
      j.chefes * 80 +
      j.melhor_sobrevivencia * 30 +
      j.conquistas * 50,
  );
}

/** Limpa o nome das armas (vai aparecer para outros jogadores). */
export function limparArma(a: Arma): Arma {
  if (!a) return null;
  return { ...a, nome: a.nome.replace(/[<>"'`\\]/g, "").slice(0, 40) };
}

/**
 * Só deixa no visual itens que a pessoa pode usar: grátis, liberados pelo nível
 * ou que ela tem no inventário do servidor (compra ou relíquia).
 */
export async function visualPermitido(userId: string, nivel: number, visual: Perfil["visual"]) {
  const db = createServiceClient();
  const ids = Object.values(visual).filter((v): v is string => typeof v === "string");
  if (!ids.length) return {};
  const [{ data: itens }, { data: meus }] = await Promise.all([
    db.from("zz_cosmetics").select("id, slot, free, level, price, boss").in("id", ids),
    db.from("zz_owned_cosmetics").select("cosmetic_id").eq("user_id", userId),
  ]);
  const tenho = new Set((meus ?? []).map((m) => m.cosmetic_id));
  const out: Record<string, string> = {};
  for (const [slot, id] of Object.entries(visual)) {
    const item = itens?.find((i) => i.id === id && i.slot === slot);
    if (!item) continue;
    const pode = item.free || (item.level && !item.price && !item.boss && nivel >= item.level) || tenho.has(item.id);
    if (pode) out[slot] = item.id;
  }
  return out;
}

/** Sorteia relíquias: 0,6% por chefe derrotado, só itens que a pessoa ainda não tem. */
export async function sortearReliquias(userId: string, chefes: string[]): Promise<string[]> {
  if (!chefes.length) return [];
  const db = createServiceClient();
  const ganhou: string[] = [];
  for (const chefe of chefes) {
    if (randomInt(0, 1_000_000) >= CHANCE_RELIQUIA * 1_000_000) continue;
    const [{ data: pool }, { data: meus }] = await Promise.all([
      db.from("zz_cosmetics").select("id").eq("boss", chefe).eq("active", true),
      db.from("zz_owned_cosmetics").select("cosmetic_id").eq("user_id", userId),
    ]);
    const tenho = new Set([...(meus ?? []).map((m) => m.cosmetic_id), ...ganhou]);
    const livres = (pool ?? []).map((p) => p.id).filter((id) => !tenho.has(id));
    if (!livres.length) continue;
    const id = livres[randomInt(0, livres.length)];
    const { error } = await db.from("zz_owned_cosmetics").insert({ user_id: userId, cosmetic_id: id, source: "reliquia" });
    if (!error) ganhou.push(id);
  }
  return ganhou;
}

/** Saldo e inventário de quem está logado (lidos com a sessão dele, pela RLS). */
export async function estadoDaConta(userId: string) {
  const supabase = await createClient();
  const [{ data: carteira }, { data: itens }] = await Promise.all([
    supabase.from("zz_wallets").select("cerebros").eq("user_id", userId).maybeSingle(),
    supabase.from("zz_owned_cosmetics").select("cosmetic_id").eq("user_id", userId).order("created_at"),
  ]);
  return { cerebros: carteira?.cerebros ?? 0, cosmeticos: (itens ?? []).map((i) => i.cosmetic_id) };
}

/** Quem está chamando a API do jogo (null se não logado ou bloqueado). */
export async function jogadorLogado() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: perfil } = await supabase
    .from("mc_profiles")
    .select("id, username, display_name, banned, onboarded")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!perfil || perfil.banned) return null;
  return perfil;
}

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Lê o corpo JSON com limite de tamanho. */
export async function lerCorpo(req: Request, max = 8_000): Promise<unknown> {
  const txt = await req.text();
  if (txt.length > max) return null;
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- save na nuvem
const SLOT_ARMA: Record<string, "primaria" | "secundaria"> = {
  pistola: "secundaria", submetralhadora: "secundaria", besta: "secundaria",
  fuzil: "primaria", escopeta: "primaria", sniper: "primaria", lancachamas: "primaria", lancagranadas: "primaria", metralhadora: "primaria",
};
/** Mesma conta da maestria do jogo (dados.js → maestria). */
function maestriaDe(kills: number): number {
  let n = 1;
  while (n < 10 && kills >= Math.round(30 * Math.pow(n, 1.6))) n++;
  return n;
}
const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

/** Confere o formato básico do save e tira dele o resumo que vai para o ranking. */
export function resumoDoSave(dados: unknown): Perfil | null {
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) return null;
  const s = dados as Record<string, unknown>;
  if (!Array.isArray(s.inv) || s.inv.length > 300) return null;
  const melhor = (slot: "primaria" | "secundaria") => {
    let top: Arma = null;
    for (const a of s.inv as Record<string, unknown>[]) {
      if (!a || typeof a !== "object" || typeof a.tipo !== "string" || SLOT_ARMA[a.tipo] !== slot) continue;
      const arma = armaSchema.parse({ tipo: a.tipo, tier: num(a.tier, 5), maestria: maestriaDe(num(a.kills, 1e7)), nome: typeof a.nome === "string" ? a.nome : "" });
      if (poderArma(arma) > poderArma(top)) top = arma;
    }
    return limparArma(top);
  };
  const perfil = perfilSchema.safeParse({
    nivel: Math.max(1, num(s.nivel, 999)),
    conquistas: s.conquistas && typeof s.conquistas === "object" ? Math.min(200, Object.keys(s.conquistas).length) : 0,
    primaria: melhor("primaria"),
    secundaria: melhor("secundaria"),
    visual: s.visual && typeof s.visual === "object" ? s.visual : {},
  });
  return perfil.success ? perfil.data : null;
}

/** Resumo curto mostrado quando o jogo pergunta qual progresso manter. */
export function vitrineDoSave(dados: Record<string, unknown>) {
  const st = (dados.stats ?? {}) as Record<string, unknown>;
  return {
    nivel: num(dados.nivel, 999) || 1,
    grana: num(dados.grana, 1e12),
    armas: Array.isArray(dados.inv) ? dados.inv.length : 0,
    raids: num(st.raids, 1e7),
    extracoes: num(st.extracoes, 1e7),
  };
}
