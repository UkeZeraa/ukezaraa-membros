import type { Post } from "@/lib/data/public";
import { dateOnly, POST_KIND_LABEL, TIER_NAMES } from "@/lib/format";

export function PostList({ posts, empty }: { posts: Post[]; empty: string }) {
  if (posts.length === 0) return <p className="text-nevoa">{empty}</p>;
  return (
    <ol className="space-y-12">
      {posts.map((p) => (
        <li key={p.id} className="max-w-[68ch] border-l border-veu pl-5" data-reveal="left">
          <p className="font-mono text-xs uppercase tracking-[0.12em] text-nevoa">
            <time dateTime={p.published_at}>{dateOnly(p.published_at)}</time> · {POST_KIND_LABEL[p.kind] ?? "Novidade"}
            {p.min_tier > 0 && <> · para {TIER_NAMES[p.min_tier] ?? "apoiadores"}+</>}
            {p.pinned && <> · fixado</>}
          </p>
          <h3 className="mt-2 text-3xl font-extrabold uppercase">{p.title}</h3>
          <p className="mt-2 whitespace-pre-line">{p.body}</p>
        </li>
      ))}
    </ol>
  );
}
