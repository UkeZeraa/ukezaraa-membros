"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { pingSystem } from "@/components/system-hud";
import type { ChapterInfo, Panel } from "@/lib/data/stories";
import { toEmbedUrl, toInstagramEmbed } from "@/lib/embed";
import { browserClient, friendlyError, type PublicSupabase } from "@/lib/supabase/browser";

const REACTIONS: [string, string, string][] = [
  ["fogo", "🔥", "Épico"],
  ["choque", "😱", "Chocado"],
  ["risada", "😂", "Rindo"],
  ["choro", "😭", "Chorando"],
  ["amor", "🖤", "Amei"],
];

function VideoPanel({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  return (
    <>
      <video
        ref={ref}
        className="panel-media"
        src={src}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        data-autoplay="1"
      />
      <button
        type="button"
        onClick={() => {
          setMuted((m) => !m);
          void ref.current?.play().catch(() => undefined);
        }}
        className="absolute bottom-3 right-3 z-[2] bg-breu/80 px-2.5 py-1 font-mono text-xs uppercase text-osso backdrop-blur hover:bg-osso hover:text-breu"
        aria-label={muted ? "Ligar o som" : "Desligar o som"}
      >
        {muted ? "♪ som" : "■ mudo"}
      </button>
    </>
  );
}

function PanelView({ p, index }: { p: Panel; index: number }) {
  const fx = p.effect === "nenhum" ? "" : `fx-${p.effect}`;
  let media: React.ReactNode = null;
  if (p.kind === "imagem") {
    // eslint-disable-next-line @next/next/no-img-element
    media = <img className="panel-media" src={p.url} alt={p.caption ?? `Quadro ${index + 1}`} loading={index < 2 ? "eager" : "lazy"} decoding="async" />;
  } else if (p.kind === "video") {
    media = <VideoPanel src={p.url} />;
  } else if (p.kind === "instagram") {
    const src = toInstagramEmbed(p.url);
    media = src ? (
      <iframe src={src} title={p.caption ?? "Episódio no Instagram"} loading="lazy" className="panel-media mx-auto h-[min(780px,140vw)] max-w-[540px] bg-white" allowFullScreen />
    ) : null;
  } else if (p.kind === "youtube") {
    const src = toEmbedUrl(p.url);
    media = src ? (
      <iframe src={src} title={p.caption ?? "Vídeo"} loading="lazy" className="panel-media aspect-video" allow="encrypted-media; picture-in-picture" allowFullScreen />
    ) : null;
  }
  if (!media) return null;
  return (
    <figure className="m-0">
      <div className={`panel-wrap ${fx}`}>{media}</div>
      {p.caption && <figcaption className="caption-box" data-reveal="slam">{p.caption}</figcaption>}
    </figure>
  );
}

export function Reader({
  sb,
  chapter,
  panels,
  loggedIn,
}: {
  sb: PublicSupabase;
  chapter: ChapterInfo;
  panels: Panel[];
  loggedIn: boolean;
}) {
  const [progress, setProgress] = useState(0);
  const [reactions, setReactions] = useState(chapter.reactions);
  const [mine, setMine] = useState(chapter.my_reaction);
  const [read, setRead] = useState(chapter.read);
  const [msg, setMsg] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const markedRef = useRef(false);

  // Barra de leitura.
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 1);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  // Chegou no fim: marca como lido (e o Sistema confere a missão).
  useEffect(() => {
    if (!loggedIn || !endRef.current) return;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || markedRef.current) return;
      markedRef.current = true;
      const { error } = await browserClient(sb).rpc("mc_mark_read", { p_chapter: chapter.id });
      if (!error) {
        setRead(true);
        pingSystem();
      }
    });
    io.observe(endRef.current);
    return () => io.disconnect();
  }, [sb, chapter.id, loggedIn]);

  async function react(kind: string) {
    if (!loggedIn) {
      setMsg("Entre na sua conta para reagir.");
      return;
    }
    const next = mine === kind ? null : kind;
    const { data, error } = await browserClient(sb).rpc("mc_react", { p_chapter: chapter.id, p_kind: next });
    if (error) {
      setMsg(friendlyError(error));
      return;
    }
    const out = data as { reactions: Record<string, number>; my_reaction: string | null };
    setReactions(out.reactions);
    setMine(out.my_reaction);
  }

  const base = `/ler/${chapter.story_id}`;

  return (
    <div className="-mx-5">
      <div className="fixed inset-x-0 top-[4.25rem] z-40 h-[3px] bg-veu/60" aria-hidden="true">
        <div className="h-full origin-left bg-osso" style={{ transform: `scaleX(${progress})` }} />
      </div>

      <header className="mx-auto max-w-3xl px-5 pb-10 pt-14 text-center">
        <Link href={`/historias/${chapter.story_id}`} className="kicker justify-center no-underline hover:text-osso">
          {chapter.story_title}
        </Link>
        <p className="mt-4 font-display text-8xl font-extrabold italic leading-none text-nevoa/40" aria-hidden="true">
          {String(chapter.number).padStart(2, "0")}
        </p>
        <h1 className="-mt-6 text-4xl md:text-6xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          {chapter.title ?? `Capítulo ${chapter.number}`}
        </h1>
      </header>

      <div className="mx-auto flex max-w-3xl flex-col gap-6 md:gap-10">
        {panels.length === 0 ? (
          <p className="px-5 text-center text-nevoa">Os quadros deste capítulo ainda estão sendo desenhados.</p>
        ) : (
          panels.map((p, i) => <PanelView key={p.id} p={p} index={i} />)
        )}
      </div>

      <div ref={endRef} className="mx-auto mt-20 max-w-3xl px-5">
        <div className="frame p-6 text-center md:p-10" data-reveal="slam">
          <p className="font-display text-5xl font-extrabold uppercase italic" style={{ fontVariationSettings: '"wdth" 70' }}>
            Fim do capítulo {chapter.number}
          </p>
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.15em] text-nevoa">
            {read ? "marcado como lido" : loggedIn ? "chegou ao fim" : "entre para salvar seu progresso"}
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-2" role="group" aria-label="Reagir ao capítulo">
            {REACTIONS.map(([k, emoji, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => react(k)}
                aria-pressed={mine === k}
                className={`flex min-w-16 flex-col items-center border px-3 py-2 transition-transform hover:-translate-y-0.5 ${mine === k ? "border-osso bg-osso text-breu" : "border-veu hover:border-nevoa"}`}
              >
                <span className="text-2xl" aria-hidden="true">{emoji}</span>
                <span className="font-mono text-[0.65rem] uppercase">{label}</span>
                <span className="font-mono text-xs tabular-nums">{reactions[k] ?? 0}</span>
              </button>
            ))}
          </div>
          {msg && <p className="mt-4 text-sm text-fome" role="alert">{msg}</p>}

          <div className="mt-10 flex flex-wrap justify-center gap-3">
            {chapter.prev !== null && <Link href={`${base}/${chapter.prev}`} className="btn btn-ghost">← Anterior</Link>}
            {chapter.next !== null ? (
              <Link href={`${base}/${chapter.next}`} className="btn btn-primary">Próximo capítulo →</Link>
            ) : (
              <Link href="/#votacao" className="btn btn-primary">Decidir o que acontece</Link>
            )}
          </div>
          <p className="mt-6 text-nevoa">
            Tem uma teoria? <Link href="/membros/chat?sala=teorias">Conte no chat #Teorias</Link> ou{" "}
            <Link href="/membros/ideias">mande uma ideia para a história</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
