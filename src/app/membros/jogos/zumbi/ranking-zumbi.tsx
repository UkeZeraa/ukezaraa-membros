import { createClient } from "@/lib/supabase/server";

type Linha = { pos: number; username: string; nivel: number; extracoes: number; chefes: number; melhor_onda: number; poder: number };

const TIERS = ["Comum", "Incomum", "Raro", "Épico", "Lendário", "Mítico"];

/** Ranking de Poder do Apocalipse Z (o mesmo que aparece dentro do jogo). */
export async function RankingZumbi({ limite = 10, eu }: { limite?: number; eu?: string }) {
  const supabase = await createClient();
  const [{ data }, { data: minha }] = await Promise.all([
    supabase.rpc("zz_ranking", { p_limit: limite }),
    supabase.rpc("zz_my_rank"),
  ]);
  const linhas = (data as (Linha & { primaria: { tier: number; nome: string } | null })[] | null) ?? [];
  const meu = (minha as { pos: number; poder: number }[] | null)?.[0];

  if (linhas.length === 0) {
    return <p className="mt-4 text-nevoa">Ninguém extraiu ainda. Seja o primeiro nome do ranking!</p>;
  }
  return (
    <>
      <ol className="mt-4 divide-y divide-veu border-y border-veu">
        {linhas.map((r) => (
          <li key={r.username} className={`flex items-center gap-3 py-3 ${r.username === eu ? "text-ambar" : ""}`}>
            <span className="w-8 text-right font-bold tabular-nums text-nevoa">{Number(r.pos) <= 3 ? ["🥇", "🥈", "🥉"][Number(r.pos) - 1] : r.pos}</span>
            <span className="min-w-0 flex-1 truncate">
              <span className="font-bold">@{r.username}</span>
              <span className="ml-2 text-sm text-nevoa">
                nível {r.nivel} · {r.extracoes} extrações · {r.chefes} chefes · onda {r.melhor_onda}
                {r.primaria ? ` · ${r.primaria.nome || "arma"} (${TIERS[r.primaria.tier] ?? ""})` : ""}
              </span>
            </span>
            <span className="font-bold tabular-nums">⚡ {r.poder.toLocaleString("pt-BR")}</span>
          </li>
        ))}
      </ol>
      {meu && Number(meu.pos) > limite && (
        <p className="mt-3 text-sm text-nevoa">
          Você está em <strong className="text-osso">{meu.pos}º</strong> com ⚡ {meu.poder.toLocaleString("pt-BR")} de poder.
        </p>
      )}
    </>
  );
}

type Semana = { pos: number; username: string; pontos: number; abates: number; extracoes: number; chefes: number; melhor_onda: number; raids: number };

/** Temporada da semana (zera segunda 00:00) com os recordes da semana. */
export async function RankingSemana({ limite = 10, eu }: { limite?: number; eu?: string }) {
  const supabase = await createClient();
  const [{ data: pontos }, { data: abates }, { data: chefes }, { data: onda }] = await Promise.all([
    supabase.rpc("zz_ranking_semana", { p_ordem: "pontos", p_limit: limite }),
    supabase.rpc("zz_ranking_semana", { p_ordem: "abates", p_limit: 1 }),
    supabase.rpc("zz_ranking_semana", { p_ordem: "chefes", p_limit: 1 }),
    supabase.rpc("zz_ranking_semana", { p_ordem: "onda", p_limit: 1 }),
  ]);
  const lista = (pontos as Semana[] | null) ?? [];
  const top = (d: unknown) => ((d as Semana[] | null) ?? [])[0];
  const recordes = [
    { titulo: "Mais abates", l: top(abates), valor: (l: Semana) => `🧟 ${l.abates.toLocaleString("pt-BR")}`, ok: (l: Semana) => l.abates > 0 },
    { titulo: "Mais chefes", l: top(chefes), valor: (l: Semana) => `💀 ${l.chefes}`, ok: (l: Semana) => l.chefes > 0 },
    { titulo: "Maior onda (Sobrevivência)", l: top(onda), valor: (l: Semana) => `♾ ${l.melhor_onda}`, ok: (l: Semana) => l.melhor_onda > 0 },
  ];

  return (
    <>
      <ul className="mt-4 grid gap-3 sm:grid-cols-3">
        {recordes.map((r) => (
          <li key={r.titulo} className="frame p-4">
            <p className="kicker">{r.titulo}</p>
            {r.l && r.ok(r.l) ? (
              <p className="mt-2"><span className="font-bold">@{r.l.username}</span> <span className="float-right font-bold">{r.valor(r.l)}</span></p>
            ) : (
              <p className="mt-2 text-nevoa">Vago — pode ser seu.</p>
            )}
          </li>
        ))}
      </ul>
      {lista.length === 0 ? (
        <p className="mt-4 text-nevoa">Ninguém jogou esta semana ainda. A temporada é sua!</p>
      ) : (
        <ol className="mt-4 divide-y divide-veu border-y border-veu">
          {lista.map((r) => (
            <li key={r.username} className={`flex items-center gap-3 py-3 ${r.username === eu ? "text-ambar" : ""}`}>
              <span className="w-8 text-right font-bold tabular-nums text-nevoa">{Number(r.pos) <= 3 ? ["🥇", "🥈", "🥉"][Number(r.pos) - 1] : r.pos}</span>
              <span className="min-w-0 flex-1 truncate">
                <span className="font-bold">@{r.username}</span>
                <span className="ml-2 text-sm text-nevoa">{r.raids} raids · {r.abates} abates · {r.extracoes} extrações · {r.chefes} chefes</span>
              </span>
              <span className="font-bold tabular-nums">🏆 {r.pontos.toLocaleString("pt-BR")}</span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
