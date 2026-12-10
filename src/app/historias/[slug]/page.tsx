import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Kinetic } from "@/components/kinetic";
import { StoryCover } from "@/components/story-card";
import { getChapters, getStory, STORY_STATUS } from "@/lib/data/stories";
import { getEpisodes } from "@/lib/data/episodes";
import { dateOnly, dateTime, TIER_NAMES } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const story = /^[a-z0-9-]{2,60}$/.test(slug) ? await getStory(slug) : null;
  return { title: story?.title ?? "História", description: story?.synopsis ?? undefined };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) notFound();
  const [story, chapters, { episodes }] = await Promise.all([getStory(slug), getChapters(slug), getEpisodes({ story: slug, limit: 60 })]);
  if (!story) notFound();
  // Decisão de cada parte (o episódio do Instagram com o mesmo número do capítulo).
  const byPart = new Map(episodes.filter((e) => e.video.part != null).map((e) => [e.video.part as number, e]));
  const first = chapters[0];
  const firstUnread = chapters.find((c) => c.open && !c.read);

  return (
    <div className="grid gap-12 pt-14 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside>
        <div className="frame aspect-[3/4] overflow-hidden" data-reveal="slam">
          <StoryCover story={story} />
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {firstUnread && (
            <Link href={`/ler/${story.id}/${firstUnread.number}`} className="btn btn-primary">
              {firstUnread === first ? "Começar a ler" : `Continuar: cap. ${firstUnread.number}`}
            </Link>
          )}
          {first && firstUnread !== first && (
            <Link href={`/ler/${story.id}/${first.number}`} className="btn btn-ghost">Do começo</Link>
          )}
        </div>
      </aside>

      <section aria-labelledby="titulo">
        <p className="kicker"><span className="text-osso">{STORY_STATUS[story.status] ?? "História"}</span> {chapters.length} capítulos</p>
        <h1 id="titulo" className="mt-4 text-6xl md:text-7xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          <Kinetic text={story.title} />
        </h1>
        {story.synopsis && <p className="mt-5 max-w-2xl whitespace-pre-line text-lg text-nevoa">{story.synopsis}</p>}

        <ol className="mt-12 border-t border-veu">
          {chapters.map((c, i) => {
            const future = new Date(c.public_at) > new Date();
            return (
              <li key={c.id} data-reveal="left" style={{ "--d": `${Math.min(i, 10) * 45}ms` } as React.CSSProperties}>
                <Link
                  href={`/ler/${story.id}/${c.number}`}
                  className={`group flex items-center gap-5 border-b border-veu py-4 no-underline transition-colors hover:bg-carvao/70 ${c.open ? "" : "text-nevoa"}`}
                >
                  <span className="w-16 font-display text-4xl font-extrabold italic tabular-nums text-nevoa group-hover:text-osso">
                    {String(c.number).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xl font-bold uppercase">{c.title ?? `Capítulo ${c.number}`}</span>
                    <span className="font-mono text-xs uppercase tracking-[0.08em] text-nevoa">
                      {future ? `público em ${dateTime(c.public_at)}` : dateOnly(c.public_at)}
                    </span>
                  </span>
                  {(() => {
                    const d = byPart.get(c.number)?.decision;
                    if (!d) return null;
                    if (d.isOpen) return <span className="tag text-ambar">votação aberta</span>;
                    const w = d.options.find((o) => o.id === d.winnerId);
                    return w ? <span className="tag hidden max-w-48 truncate text-nevoa sm:inline-block">escolha: {w.label}</span> : null;
                  })()}
                  {c.read && <span className="tag text-musgo">lido</span>}
                  {!c.open && c.min_tier > 0 && <span className="tag text-ambar">{TIER_NAMES[c.min_tier] ?? "Apoiador"}+</span>}
                  {!c.open && c.min_tier === 0 && future && <span className="tag text-ambar">em breve</span>}
                  {c.open && future && <span className="tag text-ambar">antecipado</span>}
                  <span aria-hidden="true" className="translate-x-0 transition-transform group-hover:translate-x-1">→</span>
                </Link>
              </li>
            );
          })}
        </ol>
        {chapters.length === 0 && <p className="mt-8 text-nevoa">O primeiro capítulo está quase saindo.</p>}
        {episodes.length > 0 && (
          <p className="mt-8">
            <Link href={`/episodios?historia=${story.id}`} className="btn btn-ghost">
              Ver os {episodes.length} episódios do Instagram e as votações
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
