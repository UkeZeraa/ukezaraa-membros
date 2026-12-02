import type { Metadata } from "next";
import Link from "next/link";
import { PostList } from "@/components/post-list";
import { getViewer } from "@/lib/auth";
import { getPollWithResults, getPosts } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { dateOnly, TIER_NAMES } from "@/lib/format";

export const metadata: Metadata = { title: "Minha área", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ senha?: string }> }) {
  const { senha } = await searchParams;
  const supabase = await createClient();
  const [viewer, posts, poll, { data: locked }] = await Promise.all([
    getViewer(),
    getPosts(30),
    getPollWithResults(),
    supabase.rpc("mc_locked_posts"),
  ]);
  const lockedPosts = (locked ?? []) as { id: string; title: string; min_tier: number; published_at: string }[];

  return (
    <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        {senha === "ok" && <p role="status" className="mb-6 text-musgo">Senha atualizada.</p>}
        <h1 className="mb-8 text-5xl">Diário da história</h1>
        <PostList posts={posts} empty="Ainda não há novidades. Elas aparecem aqui assim que forem publicadas." />
        {lockedPosts.length > 0 && (
          <div className="mt-14 border-t border-veu pt-8">
            <h2 className="text-2xl font-bold">Só para apoiadores</h2>
            <ul className="mt-4 space-y-3">
              {lockedPosts.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-2 text-nevoa">
                  <span>{p.title}</span>
                  <span>{TIER_NAMES[p.min_tier] ?? "Apoiador"}+ · {dateOnly(p.published_at)}</span>
                </li>
              ))}
            </ul>
            <Link href="/apoiar" className="btn btn-primary mt-6 no-underline">Liberar com Pix</Link>
          </div>
        )}
      </div>
      <aside className="space-y-8">
        {poll?.isOpen && (
          <div className="frame p-5">
            <p className="text-nevoa">{poll.poll.episode_label}</p>
            <p className="mt-1 text-xl font-bold">{poll.poll.question}</p>
            <p className="mt-2 text-[0.95rem]">
              {poll.myOptionId ? "Você já votou. Dá para trocar até fechar." : "Você ainda não votou."}
            </p>
            <Link href="/#votacao" className="btn btn-primary mt-4 no-underline">Ir para a votação</Link>
          </div>
        )}
        {viewer && viewer.tier === 0 && (
          <div className="hud p-5">
            <p className="hud-title">[ Missão opcional ]</p>
            <p className="mt-2 text-xl font-bold">Leia e assista antes de todo mundo.</p>
            <p className="mt-2">Com um plano de apoio os episódios chegam aqui até 72 horas antes e seu voto pesa mais.</p>
            <Link href="/apoiar" className="btn btn-primary mt-4">Ver planos</Link>
          </div>
        )}
      </aside>
    </div>
  );
}
