import Link from "next/link";
import { Crossroads } from "@/components/crossroads";
import { EpisodeCard } from "@/components/episode-card";
import { GoalList, GrowthBars } from "@/components/goals";
import { Kinetic } from "@/components/kinetic";
import { PostList } from "@/components/post-list";
import { SectionHead } from "@/components/section-head";
import { StoryCard } from "@/components/story-card";
import { getViewer } from "@/lib/auth";
import { getGoalsAndStats, getPollWithResults, getPosts, getTopInfluence } from "@/lib/data/public";
import { getContinueReading, getStoriesWithChapters } from "@/lib/data/stories";
import { getEpisodes } from "@/lib/data/episodes";
import { LEVELS } from "@/lib/format";

export default async function Home() {
  const viewer = await getViewer();
  const [poll, { goals, stats, growth }, posts, top, stories, continuing, { episodes }] = await Promise.all([
    getPollWithResults(),
    getGoalsAndStats(),
    getPosts(4),
    getTopInfluence(5),
    getStoriesWithChapters(),
    viewer ? getContinueReading() : Promise.resolve([]),
    getEpisodes({ limit: 4 }),
  ]);
  const resume = continuing.find((c) => c.next_number !== null) ?? continuing[0];

  return (
    <div className="space-y-28">
      {poll ? (
        <Crossroads data={poll} loggedIn={Boolean(viewer)} episodeHref={poll.poll.video_id ? `/episodios/${poll.poll.video_id}` : null} />
      ) : (
        <section className="relative pt-16 md:pt-24">
          <div className="pointer-events-none absolute inset-x-0 -top-10 h-[34rem] overflow-hidden" aria-hidden="true">
            <div className="speedlines" />
          </div>
          <div className="relative">
            <p className="kicker"><span className="text-osso">01</span> Conselho UkeZaraa</p>
            <h1 className="mt-4 max-w-5xl text-5xl md:text-8xl" style={{ fontVariationSettings: '"wdth" 72' }}>
              <Kinetic text="As histórias seguem o caminho que o Conselho escolhe." />
            </h1>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/historias" className="btn btn-primary">Começar a ler</Link>
              {!viewer && <Link href="/cadastrar" className="btn btn-ghost">Entrar no Conselho</Link>}
            </div>
          </div>
        </section>
      )}

      {resume && (
        <section aria-label="Continuar lendo" className="frame flex flex-wrap items-center justify-between gap-4 p-5" data-reveal="left">
          <div>
            <p className="kicker">Continuar lendo</p>
            <p className="mt-1 text-2xl font-extrabold uppercase">
              {resume.story_title} · cap. {resume.next_number ?? resume.last_number}
            </p>
          </div>
          <Link href={`/ler/${resume.story_id}/${resume.next_number ?? resume.last_number}`} className="btn btn-primary">
            {resume.next_number ? "Próximo capítulo" : "Reler o último"}
          </Link>
        </section>
      )}

      {episodes.length > 0 && (
        <section aria-labelledby="episodios-titulo">
          <SectionHead n="02" kicker="Direto do Instagram" title="Últimos episódios" id="episodios-titulo">
            <Link href="/episodios" className="btn btn-ghost px-3 py-1.5 text-xs">Ver todos</Link>
          </SectionHead>
          <div className="grid gap-12 lg:grid-cols-2">
            {episodes.map((e, i) => (
              <EpisodeCard key={e.video.id} episode={e} index={i} />
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="historias-titulo">
        <SectionHead n="03" kicker="Leitor" title="Histórias" id="historias-titulo">
          <Link href="/historias" className="btn btn-ghost px-3 py-1.5 text-xs">Ver todas</Link>
        </SectionHead>
        {stories.length === 0 ? (
          <p className="text-nevoa">Os primeiros capítulos chegam aqui junto com o próximo episódio.</p>
        ) : (
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
            {stories.slice(0, 3).map(({ story, chapters }, i) => (
              <StoryCard key={story.id} story={story} chapters={chapters} index={i} />
            ))}
          </div>
        )}
      </section>

      {!viewer && (
        <section aria-labelledby="sistema-titulo" className="grid items-center gap-10 md:grid-cols-2">
          <div data-reveal="left">
            <p className="kicker"><span className="text-osso">04</span> O Sistema</p>
            <h2 id="sistema-titulo" className="mt-3 text-4xl font-extrabold uppercase md:text-6xl">Todo dia, novas missões.</h2>
            <p className="mt-4 max-w-md text-nevoa">
              Leia um capítulo, vote no destino, desafie o Oráculo, duele na Arena. Cada missão dá influência, e influência é voto
              com mais peso e vaga no Conselho de Roteiro.
            </p>
            <Link href="/cadastrar" className="btn btn-primary mt-6">Despertar como Jogador</Link>
          </div>
          <div className="hud p-6" data-reveal="slam" aria-hidden="true">
            <p className="hud-title">[ Missões diárias ]</p>
            <ul className="mt-4 space-y-3 font-mono text-sm">
              {[
                ["Ler um capítulo", "+10"],
                ["Decidir o destino", "+10"],
                ["Desafiar o Oráculo", "+5"],
                ["Duelo na Arena", "+10"],
                ["Falar com o Conselho", "+5"],
              ].map(([t, r], i) => (
                <li key={t} className="flex justify-between gap-4 border-b border-ambar/15 pb-2">
                  <span><span className="text-ambar/60">{String(i + 1).padStart(2, "0")} </span>{t}</span>
                  <span className="text-ambar">{r}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 font-mono text-xs text-ambar/60">7 dias seguidos: bônus de +30</p>
          </div>
        </section>
      )}

      <section id="metas" aria-labelledby="metas-titulo" className="scroll-mt-24">
        <SectionHead n="05" kicker="Crescimento do canal" title="Metas" id="metas-titulo">
          <dl className="flex gap-8 font-mono text-xs uppercase tracking-[0.1em] text-nevoa">
            <div><dt>No Conselho</dt><dd className="font-display text-3xl font-extrabold text-osso" data-count={stats.members}>{stats.members}</dd></div>
            <div><dt>Apoiando</dt><dd className="font-display text-3xl font-extrabold text-osso" data-count={stats.supporters}>{stats.supporters}</dd></div>
            <div><dt>Ideias na história</dt><dd className="font-display text-3xl font-extrabold text-osso" data-count={stats.ideas_used}>{stats.ideas_used}</dd></div>
          </dl>
        </SectionHead>
        <GoalList goals={goals.filter((g) => g.status !== "arquivada")} />
        <div className="mt-12 max-w-2xl">
          <GrowthBars rows={growth} />
        </div>
      </section>

      <section aria-labelledby="influencia-titulo" className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div data-reveal="left">
          <p className="kicker"><span className="text-osso">06</span> Ranking do mês</p>
          <h2 id="influencia-titulo" className="mt-3 text-4xl font-extrabold uppercase md:text-5xl">Quem move a história</h2>
          <p className="mt-4 max-w-[52ch] text-nevoa">
            Os mais influentes votam com mais peso e os 10 primeiros do mês entram no Conselho de Roteiro, onde os próximos arcos
            são discutidos.
          </p>
          <Link href={viewer ? "/membros/ranking" : "/cadastrar"} className="btn btn-ghost mt-6">
            {viewer ? "Ver ranking completo" : "Entrar na disputa"}
          </Link>
        </div>
        {top.length > 0 ? (
          <ol className="border-t border-veu">
            {top.map((r, i) => (
              <li key={r.username} className="flex items-center gap-4 border-b border-veu py-4" data-reveal="left" style={{ "--d": `${i * 70}ms` } as React.CSSProperties}>
                <span className="w-10 font-display text-4xl font-extrabold italic text-nevoa">{r.rank}</span>
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-bold">@{r.username}</span>
                  <span className="ml-2 font-mono text-xs uppercase text-nevoa">{LEVELS[r.level]?.name}</span>
                </span>
                <span className="font-mono font-bold tabular-nums">{r.points}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="self-center text-nevoa">O ranking do mês abre com os primeiros pontos. Pode ser você.</p>
        )}
      </section>

      <section aria-labelledby="novidades-titulo">
        <SectionHead n="07" kicker="Bastidores e rumo da história" title="Diário" id="novidades-titulo" />
        <PostList posts={posts} empty="As primeiras novidades chegam junto com o próximo episódio." />
        {viewer && (
          <p className="mt-10">
            <Link href="/membros" className="btn btn-ghost">Ver tudo na sua área</Link>
          </p>
        )}
      </section>

      <section aria-labelledby="apoiar-titulo" className="relative overflow-hidden bg-osso px-6 py-14 text-breu md:px-12" data-reveal="panel">
        <div className="pointer-events-none absolute inset-0 opacity-60 [filter:invert(1)]" aria-hidden="true">
          <div className="speedlines" />
        </div>
        <div className="relative">
          <p className="font-mono text-xs uppercase tracking-[0.2em]">08 · Apoiar</p>
          <h2 id="apoiar-titulo" className="mt-3 max-w-3xl text-4xl font-extrabold uppercase md:text-6xl">
            Leia antes. Vote mais forte. Seu @ nos créditos.
          </h2>
          <p className="mt-4 max-w-xl">Planos por Pix, sem cartão e sem renovação automática.</p>
          <Link href="/apoiar" className="btn mt-8 bg-breu text-osso before:bg-fome">Ver planos de apoio</Link>
        </div>
      </section>
    </div>
  );
}
