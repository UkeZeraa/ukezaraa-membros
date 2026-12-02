import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/auth";
import { dateTime, TIER_NAMES } from "@/lib/format";
import { toEmbedUrl } from "@/lib/embed";

export const metadata: Metadata = { title: "Vídeos", robots: { index: false } };

type Video = {
  id: string;
  title: string;
  description: string | null;
  series: string | null;
  episode_label: string | null;
  embed_url: string;
  public_at: string;
  min_tier: number;
};

export default async function Page() {
  const supabase = await createClient();
  const [viewer, { data: videos }, { data: upcoming }] = await Promise.all([
    getViewer(),
    supabase
      .from("mc_videos")
      .select("id, title, description, series, episode_label, embed_url, public_at, min_tier")
      .order("public_at", { ascending: false })
      .limit(30),
    supabase.rpc("mc_upcoming_videos"),
  ]);
  const list = (videos as Video[] | null) ?? [];
  const soon = (upcoming ?? []) as { id: string; title: string; episode_label: string | null; public_at: string; min_tier: number }[];
  const now = new Date();

  return (
    <div className="space-y-14">
      <h1 className="text-5xl">Vídeos</h1>

      {soon.length > 0 && (
        <section aria-labelledby="em-breve" className="hud p-6">
          <h2 id="em-breve" className="hud-title">[ Chegando ]</h2>
          <ul className="mt-4 space-y-3">
            {soon.map((v) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2">
                <span>{v.episode_label ? `${v.episode_label} · ` : ""}{v.title}</span>
                <span className="text-nevoa">
                  {v.min_tier > (viewer?.tier ?? 0) ? `exclusivo ${TIER_NAMES[v.min_tier]}+` : `público em ${dateTime(v.public_at)}`}
                </span>
              </li>
            ))}
          </ul>
          {(viewer?.tier ?? 0) < 3 && (
            <p className="mt-5">
              <Link href="/apoiar">Planos maiores liberam os episódios mais cedo.</Link>
            </p>
          )}
        </section>
      )}

      {list.length === 0 ? (
        <p className="text-nevoa">Nenhum vídeo liberado ainda.</p>
      ) : (
        <ul className="space-y-14">
          {list.map((v) => {
            const early = new Date(v.public_at) > now;
            const src = toEmbedUrl(v.embed_url);
            return (
              <li key={v.id}>
                <p className="text-nevoa">
                  {[v.series, v.episode_label].filter(Boolean).join(" · ")}
                  {early && <span className="tag ml-2 text-ambar">Antecipado</span>}
                </p>
                <h2 className="mt-1 text-2xl font-bold">{v.title}</h2>
                {v.description && <p className="mt-2 max-w-[68ch] text-nevoa">{v.description}</p>}
                {src ? (
                  <div className="mt-4 aspect-[9/16] w-full max-w-sm overflow-hidden bg-breu sm:aspect-video sm:max-w-3xl">
                    <iframe
                      src={src}
                      title={v.title}
                      className="h-full w-full"
                      allow="encrypted-media; picture-in-picture; fullscreen"
                      referrerPolicy="strict-origin-when-cross-origin"
                      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                      loading="lazy"
                    />
                  </div>
                ) : (
                  <p className="mt-3 text-fome">Link do vídeo inválido.</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
