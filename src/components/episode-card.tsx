import Link from "next/link";
import { episodeTitle, type Episode } from "@/lib/data/episodes";
import { dateOnly } from "@/lib/format";
import { DecisionBreakdown, MetricsRow } from "./decision";

/** Capa do vídeo. Sem imagem do Hub, vira um quadro de retícula com a parte. */
export function EpisodeCover({ video, className = "" }: { video: Episode["video"]; className?: string }) {
  return video.thumbnail_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={video.thumbnail_url} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    <div className={`screentone grid h-full w-full place-items-end bg-carvao p-4 ${className}`}>
      <span className="font-display text-5xl font-extrabold uppercase leading-none" style={{ fontVariationSettings: '"wdth" 70' }}>
        {video.part != null ? `Parte ${video.part}` : "Reels"}
      </span>
    </div>
  );
}

export function EpisodeCard({ episode, index = 0 }: { episode: Episode; index?: number }) {
  const { video, decision, storyTitle } = episode;
  return (
    <article className="group grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]" data-reveal="panel" style={{ "--d": `${Math.min(index, 8) * 70}ms` } as React.CSSProperties}>
      <Link href={`/episodios/${video.id}`} className="frame relative block aspect-[9/16] overflow-hidden no-underline" aria-label={episodeTitle(video)}>
        <div className="h-full w-full transition-transform duration-700 ease-[var(--ease-anime)] group-hover:scale-[1.04]">
          <EpisodeCover video={video} />
        </div>
        {decision?.isOpen && <span className="tag absolute left-2 top-2 bg-ambar text-breu">votação aberta</span>}
      </Link>
      <div className="min-w-0">
        <p className="font-mono text-xs uppercase tracking-[0.1em] text-nevoa">
          {storyTitle ?? "UkeZaraa"}
          {video.part != null && ` · parte ${video.part}`} · {dateOnly(video.published_at)}
        </p>
        <h3 className="mt-1 text-xl font-extrabold uppercase leading-tight">
          <Link href={`/episodios/${video.id}`} className="no-underline hover:underline">{episodeTitle(video)}</Link>
        </h3>
        <MetricsRow className="mt-2" views={video.views} likes={video.likes} comments={video.comments} />
        {decision ? (
          <div className="mt-4">
            <p className="mb-2 text-sm text-nevoa">{decision.question}</p>
            <DecisionBreakdown
              compactView
              options={decision.options}
              siteWeight={decision.siteWeight}
              effectiveSiteWeight={decision.effectiveSiteWeight}
              totalVoters={decision.totalVoters}
              totalInstagram={decision.totalInstagram}
              winnerId={decision.winnerId}
            />
          </div>
        ) : (
          <p className="mt-4 text-sm text-nevoa">Sem votação neste episódio.</p>
        )}
        <Link href={`/episodios/${video.id}`} className="btn btn-ghost mt-4 px-3 py-1.5 text-xs">
          {decision?.isOpen ? "Assistir e votar" : "Assistir"}
        </Link>
      </div>
    </article>
  );
}
