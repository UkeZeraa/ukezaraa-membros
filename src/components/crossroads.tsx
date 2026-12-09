import Link from "next/link";
import type { PollWithResults } from "@/lib/data/public";
import { dateTime } from "@/lib/format";
import { DecisionBreakdown } from "./decision";
import { Kinetic } from "./kinetic";
import { VoteButton, VoteForm } from "./vote-form";

/**
 * A encruzilhada: os dois caminhos do episódio, frente a frente como numa tela de duelo.
 * As porcentagens grandes são o resultado final (site + Instagram, pelo peso do site).
 */
export function Crossroads({
  data,
  loggedIn,
  variant = "home",
  episodeHref,
}: {
  data: PollWithResults;
  loggedIn: boolean;
  variant?: "home" | "episode";
  episodeHref?: string | null;
}) {
  const { poll, options, isOpen, myOptionId, tally } = data;
  const [a, b] = options;
  if (!a || !b) return null;
  const winner = poll.winner_option_id;
  const Title = variant === "home" ? "h1" : "h2";

  return (
    <section aria-labelledby="votacao-titulo" id="votacao" className={`relative scroll-mt-24 ${variant === "home" ? "pt-10 md:pt-16" : ""}`}>
      {variant === "home" && (
        <div className="pointer-events-none absolute inset-x-0 -top-10 h-[36rem] overflow-hidden" aria-hidden="true">
          <div className="speedlines" />
        </div>
      )}
      <div className="relative">
        <p className="kicker">
          {variant === "home" && <span className="text-osso">01</span>} {poll.series} · {poll.episode_label}
          <span className={`tag ${isOpen ? "text-ambar" : "text-nevoa"}`}>
            {isOpen ? (poll.closes_at ? `fecha ${dateTime(poll.closes_at)}` : "votação aberta") : "encerrada"}
          </span>
        </p>
        <Title
          id="votacao-titulo"
          className={`mt-4 max-w-5xl ${variant === "home" ? "text-5xl md:text-8xl" : "text-4xl md:text-6xl"}`}
          style={{ fontVariationSettings: '"wdth" 72' }}
        >
          <Kinetic text={poll.question} />
        </Title>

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
                  <h3 className="text-3xl font-extrabold uppercase md:text-4xl">{o.label}</h3>
                  {o.description && <p className="max-w-sm opacity-80">{o.description}</p>}
                  <p className="font-mono text-xs uppercase tracking-[0.1em] opacity-70">
                    site {o.siteShare === null ? "–" : `${o.siteShare}%`} · instagram {o.igShare === null ? "–" : `${o.igShare}%`}
                  </p>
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
          {tally.totalVoters} {tally.totalVoters === 1 ? "membro votou" : "membros votaram"} aqui
          {tally.totalInstagram > 0 && ` · ${tally.totalInstagram} votos no Instagram`} ·{" "}
          <span className="text-ambar">o site vale {tally.effectiveSiteWeight}% da decisão</span>
        </p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <DecisionBreakdown
            options={options}
            siteWeight={tally.siteWeight}
            effectiveSiteWeight={tally.effectiveSiteWeight}
            totalVoters={tally.totalVoters}
            totalInstagram={tally.totalInstagram}
            winnerId={winner}
          />
          <div className="flex flex-col items-start gap-3 self-center">
            {isOpen && !loggedIn && <Link href="/cadastrar" className="btn btn-primary">Criar conta e votar</Link>}
            {episodeHref && <Link href={episodeHref} className="btn btn-ghost">Assistir o episódio</Link>}
            <Link href="/apoiar" className="text-sm text-nevoa">Quer que seu voto pese mais? Veja os planos de apoio.</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
