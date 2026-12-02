import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { publicSupabaseConfig } from "@/lib/config";
import { getChapter } from "@/lib/data/stories";
import { dateTime, TIER_NAMES } from "@/lib/format";
import { Reader } from "./reader";

type Params = { params: Promise<{ slug: string; n: string }> };

async function load(params: Params["params"]) {
  const { slug, n } = await params;
  if (!/^[a-z0-9-]{2,60}$/.test(slug) || !/^\d{1,4}$/.test(n)) return null;
  return getChapter(slug, Number(n));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const data = await load(params);
  if (!data) return { title: "Capítulo" };
  const { chapter } = data;
  return { title: `${chapter.story_title} · cap. ${chapter.number}${chapter.title ? ` · ${chapter.title}` : ""}` };
}

export default async function Page({ params }: Params) {
  const [data, viewer] = await Promise.all([load(params), getViewer()]);
  if (!data) notFound();
  const { chapter, panels } = data;

  if (!chapter.open) {
    const early = chapter.min_tier === 0;
    return (
      <div className="mx-auto max-w-xl pt-20 text-center">
        <p className="kicker justify-center">{chapter.story_title} · cap. {chapter.number}</p>
        <div className="hud hud-in mt-8 p-8 text-left">
          <p className="hud-title">[ Acesso restrito ]</p>
          <p className="mt-4 text-2xl font-bold">{chapter.title ?? `Capítulo ${chapter.number}`}</p>
          <p className="mt-3 text-[#a9c6d6]">
            {early
              ? `Este capítulo fica público em ${dateTime(chapter.public_at)}. Apoiadores já podem ler.`
              : `Este capítulo é exclusivo para apoiadores ${TIER_NAMES[chapter.min_tier] ?? ""} ou acima.`}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/apoiar" className="btn btn-primary">Liberar com Pix</Link>
            {!viewer && <Link href={`/entrar?next=/ler/${chapter.story_id}/${chapter.number}`} className="btn btn-ghost">Já apoio: entrar</Link>}
            {chapter.prev !== null && <Link href={`/ler/${chapter.story_id}/${chapter.prev}`} className="btn btn-ghost">← Capítulo anterior</Link>}
          </div>
        </div>
      </div>
    );
  }

  return <Reader sb={publicSupabaseConfig()} chapter={chapter} panels={panels} loggedIn={Boolean(viewer)} />;
}
