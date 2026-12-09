import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Crossroads } from "@/components/crossroads";
import { MetricsRow } from "@/components/decision";
import { getViewer } from "@/lib/auth";
import { episodeTitle, getEpisode } from "@/lib/data/episodes";
import { toInstagramEmbed } from "@/lib/embed";
import { dateOnly, dateTime } from "@/lib/format";

type Params = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NETWORK: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

async function load(params: Params["params"]) {
  const { id } = await params;
  return UUID.test(id) ? getEpisode(id) : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const data = await load(params);
  if (!data) return { title: "Episódio" };
  return { title: episodeTitle(data.video), description: data.video.caption?.slice(0, 160) ?? undefined };
}

export default async function Page({ params }: Params) {
  const [data, viewer] = await Promise.all([load(params), getViewer()]);
  if (!data) notFound();
  const { video, poll, siblings, chapter, storyTitle, prev, next } = data;
  const embed = video.network === "instagram" ? toInstagramEmbed(video.permalink) : null;

  return (
    <div className="space-y-16 pt-14">
      <header>
        <p className="kicker">
          <Link href="/episodios" className="text-osso no-underline">Episódios</Link>
          {storyTitle && video.story_id && <Link href={`/historias/${video.story_id}`} className="no-underline">{storyTitle}</Link>}
          {video.part != null && <span>parte {video.part}</span>}
        </p>
        <h1 className="mt-4 max-w-4xl text-4xl md:text-6xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          {episodeTitle(video)}
        </h1>
        <p className="mt-3 font-mono text-xs uppercase tracking-[0.1em] text-nevoa">
          Publicado em {dateOnly(video.published_at)} no {NETWORK[video.network]}
        </p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,540px)_minmax(0,1fr)]">
        <div>
          {embed ? (
            <iframe
              src={embed}
              title={`Episódio no Instagram: ${episodeTitle(video)}`}
              loading="lazy"
              className="frame h-[min(780px,150vw)] w-full bg-white"
              allowFullScreen
            />
          ) : (
            <a href={video.permalink} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              Assistir no {NETWORK[video.network]}
            </a>
          )}
          <p className="mt-3 text-sm">
            <a href={video.permalink} target="_blank" rel="noopener noreferrer">Abrir no {NETWORK[video.network]} e comentar A ou B</a>
          </p>
        </div>

        <div className="space-y-8">
          <section aria-labelledby="numeros">
            <h2 id="numeros" className="kicker">Números do episódio</h2>
            <div className="mt-3 space-y-3">
              <div>
                <p className="font-mono text-xs uppercase text-nevoa">{NETWORK[video.network]}</p>
                <MetricsRow views={video.views} likes={video.likes} comments={video.comments} shares={video.shares} saves={video.saves} />
                {video.views == null && video.likes == null && <p className="text-sm text-nevoa">As métricas chegam na próxima atualização do Hub.</p>}
              </div>
              {siblings.map((s) => (
                <div key={s.id}>
                  <p className="font-mono text-xs uppercase text-nevoa">
                    <a href={s.permalink} target="_blank" rel="noopener noreferrer">{NETWORK[s.network]}</a>
                  </p>
                  <MetricsRow views={s.views} likes={s.likes} comments={s.comments} shares={s.shares} saves={s.saves} />
                </div>
              ))}
              {video.metrics_at && (
                <p className="font-mono text-[0.7rem] uppercase text-nevoa">atualizado {dateTime(video.metrics_at)}</p>
              )}
            </div>
          </section>

          {video.caption && (
            <section aria-labelledby="legenda">
              <h2 id="legenda" className="kicker">Legenda</h2>
              <p className="mt-3 whitespace-pre-line text-nevoa">{video.caption}</p>
            </section>
          )}

          {chapter && video.story_id && (
            <section className="frame p-5">
              <p className="kicker">Leitor</p>
              <p className="mt-2 text-xl font-bold uppercase">{chapter.title ?? `Capítulo ${chapter.number}`}</p>
              <p className="mt-1 text-sm text-nevoa">O capítulo tem quadros que só saem aqui no site.</p>
              <Link href={`/ler/${video.story_id}/${chapter.number}`} className="btn btn-primary mt-4">Ler o capítulo</Link>
            </section>
          )}
        </div>
      </div>

      {poll ? (
        <Crossroads data={poll} loggedIn={Boolean(viewer)} variant="episode" />
      ) : (
        <p className="text-nevoa">Este episódio não teve votação.</p>
      )}

      <nav aria-label="Outros episódios" className="flex flex-wrap justify-between gap-3 border-t border-veu pt-6">
        {prev ? <Link href={`/episodios/${prev}`} className="btn btn-ghost">← Episódio anterior</Link> : <span />}
        {next ? <Link href={`/episodios/${next}`} className="btn btn-primary">Próximo episódio →</Link> : <span />}
      </nav>
    </div>
  );
}
