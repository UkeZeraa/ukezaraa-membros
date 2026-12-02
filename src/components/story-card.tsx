import Link from "next/link";
import type { ChapterRow, Story } from "@/lib/data/stories";
import { STORY_STATUS } from "@/lib/data/stories";

/** Capa da história. Sem imagem, vira um quadro de retícula com o título. */
export function StoryCover({ story, className = "" }: { story: Pick<Story, "title" | "cover_url">; className?: string }) {
  return story.cover_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={story.cover_url} alt="" className={`h-full w-full object-cover ${className}`} loading="lazy" />
  ) : (
    <div className={`screentone grid h-full w-full place-items-end bg-carvao p-4 ${className}`}>
      <span className="font-display text-3xl font-extrabold uppercase leading-none" style={{ fontVariationSettings: '"wdth" 70' }}>
        {story.title}
      </span>
    </div>
  );
}

export function StoryCard({ story, chapters, index }: { story: Story; chapters: ChapterRow[]; index: number }) {
  const released = chapters.filter((c) => new Date(c.public_at) <= new Date() || c.open);
  const latest = released.at(-1);
  const upcoming = chapters.find((c) => !c.open);
  return (
    <article className="group relative" data-reveal="panel" style={{ "--d": `${index * 90}ms` } as React.CSSProperties}>
      <Link href={`/historias/${story.id}`} className="block no-underline">
        <div className="frame aspect-[3/4] overflow-hidden">
          <div className="h-full w-full transition-transform duration-700 ease-[var(--ease-anime)] group-hover:scale-[1.04]">
            <StoryCover story={story} />
          </div>
          <span className="tag absolute left-3 top-3 bg-breu/80 text-osso">{STORY_STATUS[story.status] ?? story.status}</span>
          {upcoming && <span className="tag absolute right-3 top-3 bg-ambar text-breu">Novo em breve</span>}
        </div>
        <h3 className="mt-4 text-3xl font-extrabold uppercase">{story.title}</h3>
      </Link>
      <p className="mt-1 font-mono text-xs uppercase tracking-[0.12em] text-nevoa">
        {released.length} {released.length === 1 ? "capítulo" : "capítulos"}
        {latest ? ` · último: cap. ${latest.number}` : ""}
      </p>
      {story.synopsis && <p className="mt-2 line-clamp-3 text-nevoa">{story.synopsis}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {chapters[0] && (
          <Link href={`/ler/${story.id}/${chapters[0].number}`} className="btn btn-ghost px-3 py-1.5 text-xs">Do começo</Link>
        )}
        {latest && latest !== chapters[0] && (
          <Link href={`/ler/${story.id}/${latest.number}`} className="btn btn-primary px-3 py-1.5 text-xs">Último capítulo</Link>
        )}
      </div>
    </article>
  );
}
