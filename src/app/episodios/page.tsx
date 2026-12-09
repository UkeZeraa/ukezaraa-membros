import type { Metadata } from "next";
import Link from "next/link";
import { EpisodeCard } from "@/components/episode-card";
import { Kinetic } from "@/components/kinetic";
import { getEpisodes } from "@/lib/data/episodes";
import { getStories } from "@/lib/data/stories";

export const metadata: Metadata = {
  title: "Episódios",
  description: "Todos os episódios do Instagram do UkeZaraa, com a votação do Conselho e o peso dela na história.",
};

type Search = { searchParams: Promise<{ pagina?: string; historia?: string }> };

export default async function Page({ searchParams }: Search) {
  const sp = await searchParams;
  const page = /^\d{1,4}$/.test(sp.pagina ?? "") ? Number(sp.pagina) : 1;
  const story = /^[a-z0-9-]{2,60}$/.test(sp.historia ?? "") ? sp.historia : undefined;
  const [{ episodes, pages, total }, stories] = await Promise.all([getEpisodes({ page, story, limit: 18 }), getStories()]);
  const href = (p: number) => `/episodios?${new URLSearchParams({ ...(story ? { historia: story } : {}), ...(p > 1 ? { pagina: String(p) } : {}) })}`;

  return (
    <div className="space-y-14 pt-14">
      <header>
        <p className="kicker"><span className="text-osso">03</span> Do Instagram para o Conselho</p>
        <h1 className="mt-4 text-6xl md:text-8xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          <Kinetic text="Episódios" />
        </h1>
        <p className="mt-4 max-w-2xl text-nevoa">
          Todo vídeo que sai no Instagram aparece aqui, com os números dele e a votação do Conselho. Você vê quanto o voto do site
          pesou em cada escolha da história.
        </p>
      </header>

      {stories.length > 1 && (
        <nav aria-label="Filtrar por história" className="flex flex-wrap gap-2">
          <Link href="/episodios" aria-current={!story ? "page" : undefined} className="tag no-underline aria-[current=page]:bg-osso aria-[current=page]:text-breu">
            Todas
          </Link>
          {stories.map((s) => (
            <Link
              key={s.id}
              href={`/episodios?historia=${s.id}`}
              aria-current={story === s.id ? "page" : undefined}
              className="tag no-underline aria-[current=page]:bg-osso aria-[current=page]:text-breu"
            >
              {s.title}
            </Link>
          ))}
        </nav>
      )}

      {episodes.length === 0 ? (
        <p className="text-nevoa">Os episódios aparecem aqui assim que o Hub enviar os vídeos publicados.</p>
      ) : (
        <div className="grid gap-12 lg:grid-cols-2">
          {episodes.map((e, i) => (
            <EpisodeCard key={e.video.id} episode={e} index={i} />
          ))}
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-4 border-t border-veu pt-6">
          {page > 1 ? <Link href={href(page - 1)} className="btn btn-ghost">← Mais novos</Link> : <span />}
          <span className="font-mono text-xs uppercase text-nevoa">página {page} de {pages} · {total} episódios</span>
          {page < pages ? <Link href={href(page + 1)} className="btn btn-ghost">Mais antigos →</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
