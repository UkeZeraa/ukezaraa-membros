import type { Metadata } from "next";
import Link from "next/link";
import { Kinetic } from "@/components/kinetic";
import { StoryCard } from "@/components/story-card";
import { getViewer } from "@/lib/auth";
import { getContinueReading, getStoriesWithChapters } from "@/lib/data/stories";

export const metadata: Metadata = { title: "Histórias", description: "Leia os capítulos das histórias do UkeZaraa." };

export default async function Page() {
  const viewer = await getViewer();
  const [stories, continuing] = await Promise.all([getStoriesWithChapters(), viewer ? getContinueReading() : Promise.resolve([])]);

  return (
    <div className="space-y-16 pt-14">
      <header>
        <p className="kicker"><span className="text-osso">02</span> Leitor</p>
        <h1 className="mt-4 text-6xl md:text-8xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          <Kinetic text="Histórias" />
        </h1>
        <p className="mt-4 max-w-xl text-nevoa">
          Os episódios do Instagram em capítulos, mais quadros que só saem aqui. Apoiadores leem antes de todo mundo.
        </p>
      </header>

      {continuing.length > 0 && (
        <section aria-labelledby="continuar">
          <h2 id="continuar" className="kicker">Continuar lendo</h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-2">
            {continuing.slice(0, 4).map((c, i) => (
              <li key={c.story_id} data-reveal="left" style={{ "--d": `${i * 60}ms` } as React.CSSProperties}>
                <Link
                  href={`/ler/${c.story_id}/${c.next_number ?? c.last_number}`}
                  className="frame flex items-center justify-between gap-4 p-4 no-underline transition-colors hover:bg-carvao"
                >
                  <span>
                    <span className="block text-xl font-extrabold uppercase">{c.story_title}</span>
                    <span className="font-mono text-xs uppercase text-nevoa">
                      {c.next_number ? `próximo: cap. ${c.next_number}` : `leu até o cap. ${c.last_number}`}
                    </span>
                  </span>
                  <span aria-hidden="true" className="font-display text-3xl">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stories.length === 0 ? (
        <p className="text-nevoa">Nenhuma história publicada ainda. Volte logo!</p>
      ) : (
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-3">
          {stories.map(({ story, chapters }, i) => (
            <StoryCard key={story.id} story={story} chapters={chapters} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
