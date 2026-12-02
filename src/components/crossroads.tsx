import Link from "next/link";
import type { PollWithResults } from "@/lib/data/public";
import { dateTime } from "@/lib/format";
import { Kinetic } from "./kinetic";
import { VoteButton, VoteForm } from "./vote-form";

/** A encruzilhada: os dois caminhos do próximo episódio, frente a frente como numa tela de duelo. */
export function Crossroads({ data, loggedIn }: { data: PollWithResults; loggedIn: boolean }) {
  const { poll, options, isOpen, myOptionId, totalVoters } = data;
  const [a, b] = options;
  if (!a || !b) return null;
  const winner = poll.winner_option_id;
  const igTotal = a.instagram_votes + b.instagram_votes;

  return (
    <section aria-labelledby="votacao-titulo" id="votacao" className="relative scroll-mt-24 pt-10 md:pt-16">
      <div className="pointer-events-none absolute inset-x-0 -top-10 h-[36rem] overflow-hidden" aria-hidden="true">
        <div className="speedlines" />
      </div>
      <div className="relative">
        <p className="kicker">
          <span className="text-osso">01</span> {poll.series} · {poll.episode_label}
          <span className={`tag ${isOpen ? "text-ambar" : "text-nevoa"}`}>
            {isOpen ? (poll.closes_at ? `fecha ${dateTime(poll.closes_at)}` : "votação aberta") : "encerrada"}
          </span>
        </p>
        <h1 id="votacao-titulo" className="mt-4 max-w-5xl text-5xl md:text-8xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          <Kinetic text={poll.question} />
        </h1>

        <VoteForm pollId={poll.id}>
          <div className="crossroads mt-10" data-reveal="slam">
            <span className="vs-badge" aria-hidden="true">VS</span>
            {[a, b].map((o, i) => {
              const mine = myOptionId === o.id;
              const won = winner === o.id;
              return (
                <div key={o.id} className={`path ${i === 0 ? "path-a" : "path-b"}`}>
                  <span className="font-mono text-xs uppercase tracking-[0.2em] opacity-70">Caminho {i === 0 ? "A" : "B"}</span>
                  <span className="font-display text-7xl font-extrabold leading-none md:text-8xl" style={{ fontVariationSettings: '"wdth" 70' }}>
                    <span data-count={o.share}>{o.share}</span>%
                  </span>
                  <h2 className="text-3xl font-extrabold uppercase md:text-4xl">{o.label}</h2>
                  {o.description && <p className="max-w-sm opacity-80">{o.description}</p>}
                  <div className="mt-auto pt-3">
                    {won && <p className="tag mb-2">Caminho escolhido</p>}
                    {isOpen && loggedIn && <VoteButton optionId={o.id} mine={mine} tone={i === 0 ? "a" : "b"} />}
                    {mine && !isOpen && <p className="text-sm opacity-80">Seu voto</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </VoteForm>

        <div className="tug mt-4" aria-hidden="true">
          <span style={{ width: `${a.share}%`, background: "var(--color-osso)" }} />
          <span style={{ width: `${b.share}%`, background: "var(--color-nevoa)", opacity: 0.4 }} />
        </div>
        <p className="mt-3 font-mono text-xs uppercase tracking-[0.1em] text-nevoa">
          {totalVoters} {totalVoters === 1 ? "membro votou" : "membros votaram"} aqui
          {igTotal > 0 && ` · ${igTotal} votos no Instagram`} · apoiadores e jogadores de nível alto pesam mais
        </p>
        {isOpen && !loggedIn && (
          <p className="mt-6">
            <Link href="/cadastrar" className="btn btn-primary">Criar conta e votar</Link>
          </p>
        )}
      </div>
    </section>
  );
}
