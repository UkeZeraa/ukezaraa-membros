import type { Metadata } from "next";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { brl, dateTime } from "@/lib/format";
import { JOGO_URL, MOEDA } from "@/lib/zumbi";
import { PackButtons } from "./pack-buttons";

export const metadata: Metadata = { title: `${MOEDA.nome} · Apocalipse Z`, robots: { index: false } };

type Pack = { id: string; name: string; cerebros: number; bonus: number; price_cents: number };
type Item = { id: string; slot: string; name: string; rarity: number; price: number | null; boss: string | null };

const MOTIVO: Record<string, string> = { pacote: "Compra de pacote", estorno: "Estorno", cosmetico: "Cosmético", admin: "Ajuste" };
const SLOT: Record<string, string> = { roupa: "Roupa", cabeca: "Cabeça", maos: "Mãos", costas: "Costas" };
const CHEFE: Record<string, string> = { acougueiro: "Açougueiro", chefe: "Abominação", colosso: "Colosso", rainha: "Rainha" };

export default async function Page() {
  const viewer = await requireViewer("/membros/jogos/zumbi/cerebros");
  const supabase = await createClient();
  const [{ data: packs }, { data: carteira }, { data: extrato }, { data: itens }, { data: meus }] = await Promise.all([
    supabase.from("zz_credit_packs").select("id, name, cerebros, bonus, price_cents").order("sort"),
    supabase.from("zz_wallets").select("cerebros").eq("user_id", viewer.id).maybeSingle(),
    supabase.from("zz_ledger").select("delta, reason, ref, created_at").order("created_at", { ascending: false }).limit(15),
    supabase.from("zz_cosmetics").select("id, slot, name, rarity, price, boss").order("rarity"),
    supabase.from("zz_owned_cosmetics").select("cosmetic_id"),
  ]);
  const saldo = carteira?.cerebros ?? 0;
  const tenho = new Set((meus ?? []).map((m) => m.cosmetic_id));
  const vitrine = ((itens as Item[] | null) ?? []).filter((i) => i.price || i.boss);

  return (
    <div className="space-y-14">
      <header className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          <p className="kicker">Apocalipse Z</p>
          <h1 className="mt-3 text-5xl md:text-6xl">{MOEDA.icone} {MOEDA.nome}</h1>
          <p className="mt-3 max-w-[60ch] text-nevoa">
            A moeda premium do jogo. Só dá para conseguir com dinheiro de verdade (Pix ou cartão pelo Mercado Pago) e só serve
            para o visual: roupas, capacetes, luvas e mochilas engraçadas. Não compra arma nem força — o ranking continua justo.
          </p>
          <a href={JOGO_URL} className="btn btn-ghost mt-6 no-underline">▶ Voltar ao jogo</a>
        </div>
        <div className="hud p-6" data-reveal="slam">
          <p className="hud-title">[ Carteira · @{viewer.profile.username} ]</p>
          <p className="mt-2 font-display text-5xl font-extrabold">{saldo.toLocaleString("pt-BR")}</p>
          <p className="text-nevoa">{MOEDA.nome}</p>
          {saldo < 0 && <p className="mt-2 text-sm text-fome">Saldo negativo por estorno: a loja fica bloqueada até zerar.</p>}
        </div>
      </header>

      {!viewer.emailConfirmed && (
        <p role="alert" className="border-l-2 border-ambar bg-ambar/10 px-4 py-3">Confirme seu e-mail para poder comprar.</p>
      )}

      <section aria-labelledby="pacotes">
        <h2 id="pacotes" className="text-2xl font-bold">Pacotes</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {((packs as Pack[] | null) ?? []).map((p) => (
            <li key={p.id} className="frame flex flex-col gap-3 p-5">
              <p className="font-bold">{p.name}</p>
              <p className="font-display text-4xl font-extrabold">
                {MOEDA.icone} {(p.cerebros + p.bonus).toLocaleString("pt-BR")}
              </p>
              {p.bonus > 0 && <p className="text-sm text-musgo">{p.cerebros} + {p.bonus} de bônus</p>}
              <p className="text-xl font-bold">{brl(p.price_cents)}</p>
              <div className="mt-auto">
                <PackButtons packId={p.id} />
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-nevoa">
          Os {MOEDA.nome} entram assim que o Mercado Pago confirma (Pix: na hora; cartão: em até alguns minutos). Compras de
          itens digitais não têm reembolso depois de usadas; em caso de estorno ou chargeback, os {MOEDA.nome} são retirados.
        </p>
      </section>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section aria-labelledby="vitrine">
          <h2 id="vitrine" className="text-2xl font-bold">O que dá para pegar</h2>
          <p className="mt-2 text-sm text-nevoa">Compre dentro do jogo, na aba <strong className="text-osso">Visual</strong>.</p>
          <ul className="mt-4 divide-y divide-veu border-y border-veu">
            {vitrine.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-bold">{i.name}</span>
                  <span className="ml-2 text-sm text-nevoa">{SLOT[i.slot]}</span>
                </span>
                <span className="shrink-0 text-sm">
                  {tenho.has(i.id) ? (
                    <span className="text-musgo">✓ é seu</span>
                  ) : i.boss ? (
                    <span className="text-ambar">Relíquia · {CHEFE[i.boss]}</span>
                  ) : (
                    <span className="font-bold">{MOEDA.icone} {i.price}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="extrato">
          <h2 id="extrato" className="text-2xl font-bold">Extrato</h2>
          {(extrato ?? []).length === 0 ? (
            <p className="mt-3 text-nevoa">Nada ainda.</p>
          ) : (
            <ul className="mt-3 divide-y divide-veu border-y border-veu text-[0.95rem]">
              {(extrato ?? []).map((e, i) => (
                <li key={i} className="flex justify-between gap-3 py-2">
                  <span>
                    {MOTIVO[e.reason] ?? e.reason}
                    <span className="block text-xs text-nevoa">{dateTime(e.created_at)}</span>
                  </span>
                  <span className={`font-bold tabular-nums ${e.delta > 0 ? "text-musgo" : "text-fome"}`}>
                    {e.delta > 0 ? "+" : ""}{e.delta}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
