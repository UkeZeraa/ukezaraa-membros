import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dateTime, LEVELS, POINT_SOURCE_LABEL } from "@/lib/format";
import { RankingSemana, RankingZumbi } from "../jogos/zumbi/ranking-zumbi";
import { JOGO_URL } from "@/lib/zumbi";

export const metadata: Metadata = { title: "Ranking de influência", robots: { index: false } };

type BoardRow = { rank: number; username: string; display_name: string | null; points: number; level: number; council: boolean };
type Mine = { points: number; level: number; rank: number | null; vote_bonus: number; council: boolean };
type History = { amount: number; source: string; note: string | null; created_at: string };

export default async function Page() {
  const viewer = await requireViewer("/membros/ranking");
  const supabase = await createClient();
  const [{ data: board }, { data: mine }, { data: history }] = await Promise.all([
    supabase.rpc("mc_influence_board", { p_limit: 50 }),
    supabase.rpc("mc_my_influence"),
    supabase.rpc("mc_my_points", { p_limit: 20 }),
  ]);
  const rows = (board as BoardRow[] | null) ?? [];
  const me = ((Array.isArray(mine) ? mine[0] : mine) as Mine | undefined) ?? { points: 0, level: 0, rank: null, vote_bonus: 0, council: false };
  const items = (history as History[] | null) ?? [];
  const level = LEVELS[me.level] ?? LEVELS[0];
  const next = LEVELS[me.level + 1];
  const progress = next ? Math.round(((me.points - level.min) / (next.min - level.min)) * 100) : 100;

  return (
    <div className="space-y-14">
      <header className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <h1 className="text-5xl">Ranking de influência</h1>
          <p className="mt-3 max-w-[60ch] text-nevoa">
            Pontos dos últimos 30 dias. Quem participa mais pesa mais na história: nível Sábio soma +1 no seu voto, Oráculo soma
            +2 (além do peso do seu plano). Os 10 primeiros entram no <strong className="text-osso">Conselho de Roteiro</strong>,
            a sala onde os próximos arcos são discutidos com o UkeZaraa.
          </p>
        </div>
        <div className="hud p-6" data-reveal="slam">
          <p className="hud-title">[ Status · @{viewer.profile.username} ]</p>
          <p className="mt-2 font-display text-5xl font-extrabold uppercase">{level.name}</p>
          <p className="mt-1">
            {me.points} pontos{me.rank ? ` · ${me.rank}º lugar` : ""}
            {me.vote_bonus > 0 && <span className="text-musgo"> · voto +{me.vote_bonus}</span>}
          </p>
          {next ? (
            <>
              <div className="tug mt-4" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={`Progresso até ${next.name}`}>
                <span style={{ width: `${Math.max(2, progress)}%`, background: "var(--color-ambar)", boxShadow: "0 0 10px rgba(159,220,255,.8)" }} />
              </div>
              <p className="mt-2 text-sm text-nevoa">Faltam {next.min - me.points} para {next.name}{next.bonus > 0 ? ` (voto +${next.bonus})` : ""}.</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-musgo">Nível máximo. O oráculo te respeita.</p>
          )}
          {me.council ? (
            <Link href="/membros/chat?sala=conselho" className="btn btn-primary mt-5 no-underline">Entrar no Conselho de Roteiro</Link>
          ) : (
            <p className="mt-4 text-sm text-nevoa">Fique no top 10 (com 150+ pontos) para entrar no Conselho de Roteiro.</p>
          )}
        </div>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section aria-labelledby="top">
          <h2 id="top" className="text-2xl font-bold">Mais influentes do mês</h2>
          {rows.length === 0 ? (
            <p className="mt-4 text-nevoa">Ninguém pontuou ainda. Vote, jogue e mande ideias para abrir o ranking!</p>
          ) : (
            <ol className="mt-4 divide-y divide-veu border-y border-veu">
              {rows.map((r) => (
                <li key={r.username} className={`flex items-center gap-3 py-3 ${r.username === viewer.profile.username ? "text-ambar" : ""}`}>
                  <span className="w-8 text-right font-bold tabular-nums text-nevoa">{r.rank}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-bold">@{r.username}</span>
                    {r.council && <span className="ml-2 rounded bg-musgo/20 px-1.5 text-xs text-musgo">Conselho</span>}
                    <span className="ml-2 text-sm text-nevoa">{LEVELS[r.level]?.name}</span>
                  </span>
                  <span className="font-bold tabular-nums">{r.points}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="como" className="space-y-10">
          <div>
            <h2 id="como" className="text-2xl font-bold">Como ganhar pontos</h2>
            <ul className="mt-4 space-y-2">
              <li className="flex justify-between gap-3"><span>Ideia sua usada na história</span><span className="font-bold">+130</span></li>
              <li className="flex justify-between gap-3"><span>Ideia aprovada</span><span className="font-bold">+30</span></li>
              <li className="flex justify-between gap-3"><span>Vencer na <Link href="/membros/jogos">Arena do Quiz</Link></span><span className="font-bold">+30 / 20 / 10</span></li>
              <li className="flex justify-between gap-3"><span><Link href="/membros/jogos/palavra">Palavra do Oráculo</Link></span><span className="font-bold">+5 a +30</span></li>
              <li className="flex justify-between gap-3"><span>Votar no episódio</span><span className="font-bold">+5</span></li>
            </ul>
            <p className="mt-3 text-sm text-nevoa">
              Jogos: até 90 pontos por dia. Pontos só valem para contas com e-mail confirmado e mais de 24 horas. Contas falsas ou
              combinadas para farmar pontos são bloqueadas e perdem tudo.
            </p>
          </div>
          <div>
            <h2 className="text-2xl font-bold">Meus últimos pontos</h2>
            {items.length === 0 ? (
              <p className="mt-3 text-nevoa">Nada ainda.</p>
            ) : (
              <ul className="mt-3 divide-y divide-veu border-y border-veu text-[0.95rem]">
                {items.map((h, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span className="min-w-0">
                      {POINT_SOURCE_LABEL[h.source] ?? h.source}
                      {h.note && <span className="block truncate text-sm text-nevoa">{h.note}</span>}
                      <span className="block text-xs text-nevoa">{dateTime(h.created_at)}</span>
                    </span>
                    <span className={`font-bold tabular-nums ${h.amount > 0 ? "text-musgo" : "text-fome"}`}>
                      {h.amount > 0 ? "+" : ""}{h.amount}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section id="zumbi" aria-labelledby="zumbi-titulo" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="zumbi-titulo" className="text-2xl font-bold">Apocalipse Z · Ranking de poder</h2>
            <p className="mt-2 max-w-[60ch] text-sm text-nevoa">
              Poder = nível, melhores armas, abates, extrações, chefes derrotados, recorde na Sobrevivência e conquistas.
              Só contam raids conferidas pelo servidor.
            </p>
          </div>
          <a href={JOGO_URL} className="btn btn-primary no-underline">▶ Jogar</a>
        </div>
        <div className="mt-6 grid gap-12 lg:grid-cols-2">
          <div>
            <h3 className="text-xl font-bold">📅 Temporada da semana</h3>
            <p className="mt-1 text-sm text-nevoa">
              Zera toda segunda às 00:00. Pontos = abates × 0,3 + extrações × 25 + chefes × 80 + maior onda na Sobrevivência × 10.
            </p>
            <RankingSemana limite={20} eu={viewer.profile.username} />
          </div>
          <div>
            <h3 className="text-xl font-bold">⚡ Poder (geral)</h3>
            <RankingZumbi limite={50} eu={viewer.profile.username} />
          </div>
        </div>
      </section>
    </div>
  );
}
