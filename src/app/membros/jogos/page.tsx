import type { Metadata } from "next";
import Link from "next/link";
import { publicSupabaseConfig } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { timeOnly } from "@/lib/format";
import { QuizLobbyActions } from "./lobby-actions";
import { RankingSemana } from "./zumbi/ranking-zumbi";
import { requireViewer } from "@/lib/auth";
import { COMPRAR_URL, JOGO_URL, MOEDA } from "@/lib/zumbi";

export const metadata: Metadata = { title: "Jogos", robots: { index: false } };

type OpenRoom = { code: string; host: string; status: "lobby" | "playing"; players: number; created_at: string };

export default async function Page() {
  const viewer = await requireViewer("/membros/jogos");
  const supabase = await createClient();
  const [{ data: rooms }, { data: word }, { data: carteira }] = await Promise.all([
    supabase.rpc("mc_quiz_rooms"),
    supabase.rpc("mc_word_state"),
    supabase.from("zz_wallets").select("cerebros").eq("user_id", viewer.id).maybeSingle(),
  ]);
  const open = (rooms as OpenRoom[] | null) ?? [];
  const wordDone = Boolean((word as { finished?: boolean } | null)?.finished);

  return (
    <div className="space-y-14">
      <header className="max-w-3xl">
        <p className="kicker">Influência em jogo</p>
        <h1 className="mt-3 text-5xl md:text-7xl">Jogos do Conselho</h1>
        <p className="mt-3 text-nevoa">
          Jogue com o pessoal e ganhe pontos de influência. Quem tem mais influência vota com mais peso e entra no Conselho de
          Roteiro, a sala onde os próximos arcos são discutidos. Até 90 pontos de jogo por dia.
        </p>
      </header>

      <section aria-labelledby="zumbi" className="frame relative overflow-hidden p-6 md:p-10" data-reveal="slam">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div>
            <p className="kicker"><span className="text-fome">● novo</span> 3D · PC e celular</p>
            <h2 id="zumbi" className="mt-3 text-5xl font-extrabold uppercase md:text-6xl">Apocalipse Z</h2>
            <p className="mt-3 max-w-md text-nevoa">
              Entre na raid, sobreviva às hordas, derrote os chefes e chegue ao helicóptero com o loot. Suba em carros, fuja do
              cutelo do Açougueiro e cuidado com os urubus. Seu poder entra no ranking do Conselho.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {/* arquivo estático: <a> comum, não Link */}
              <a href={JOGO_URL} className="btn btn-primary no-underline">▶ Jogar agora</a>
              <Link href={COMPRAR_URL} className="btn btn-ghost no-underline">
                {MOEDA.icone} {(carteira?.cerebros ?? 0).toLocaleString("pt-BR")} {MOEDA.nome}
              </Link>
            </div>
            <p className="mt-4 font-mono text-xs uppercase text-nevoa">
              {MOEDA.nome} compram roupas, capacetes, luvas e mochilas. Relíquias só caem dos chefes (0,6%).
            </p>
          </div>
          <div>
            <h3 className="kicker">📅 Temporada da semana · zera segunda</h3>
            <RankingSemana limite={5} eu={viewer.profile.username} />
            <Link href="/membros/ranking#zumbi" className="mt-3 inline-block text-sm">Ver o ranking completo →</Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="arena" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="frame relative overflow-hidden p-6 md:p-8" data-reveal="slam">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true"><div className="speedlines" /></div>
          <div className="relative">
          <p className="kicker"><span className="text-fome">● ao vivo</span> 2 a 20 pessoas</p>
          <h2 id="arena" className="mt-3 text-5xl font-extrabold uppercase">Arena do Quiz</h2>
          <p className="mt-3 max-w-md text-nevoa">
            Todo mundo vê a mesma pergunta ao mesmo tempo. Acertar vale 500, e responder rápido vale até mais 500. O relógio é do
            servidor, então não dá para trapacear.
          </p>
          <p className="mt-3 font-mono text-xs uppercase text-nevoa">Pódio: 1º 30 pts · 2º 20 · 3º 10 · quem acertou alguma 5 (valendo com 2+ jogadores).</p>
          <div className="mt-6">
            <QuizLobbyActions sb={publicSupabaseConfig()} />
          </div>
          </div>
        </div>

        <div>
          <h3 className="kicker">Partidas abertas</h3>
          {open.length === 0 ? (
            <p className="mt-3 text-nevoa">Nenhuma agora. Crie uma e chame o pessoal no chat #Jogos.</p>
          ) : (
            <ul className="mt-3 divide-y divide-veu border-y border-veu">
              {open.map((r) => (
                <li key={r.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-bold">
                      #{r.code} <span className="font-normal text-nevoa">de @{r.host}</span>
                    </p>
                    <p className="text-sm text-nevoa">
                      {r.players} {Number(r.players) === 1 ? "pessoa" : "pessoas"} · criada {timeOnly(r.created_at)}
                    </p>
                  </div>
                  {r.status === "lobby" ? (
                    <Link href={`/membros/jogos/quiz/${r.code}`} className="btn btn-primary py-2 no-underline">Entrar</Link>
                  ) : (
                    <Link href={`/membros/jogos/quiz/${r.code}`} className="btn btn-ghost py-2 no-underline">Assistir</Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section aria-labelledby="palavra" className="hud p-6 md:p-10" data-reveal="panel">
        <p className="hud-title">[ Desafio diário · a mesma para todos ]</p>
        <h2 id="palavra" className="mt-3 text-5xl font-extrabold uppercase text-osso">Palavra do Oráculo</h2>
        <p className="mt-3 max-w-xl text-[#a9c6d6]">
          Descubra a palavra de 5 letras em até 6 tentativas. Menos tentativas, mais pontos: de 30 (de primeira) a 5.
        </p>
        <Link href="/membros/jogos/palavra" className="btn btn-primary mt-6">
          {wordDone ? "Ver meu resultado de hoje" : "Jogar a palavra de hoje"}
        </Link>
      </section>
    </div>
  );
}
