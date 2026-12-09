import "server-only";
import { createClient } from "@/lib/supabase/server";
import { buildTally, getPollWithResults, type Poll, type PollOption, type PollResult } from "@/lib/data/public";
import { getChapters, getStories } from "@/lib/data/stories";

export type HubVideo = {
  id: string;
  network: "instagram" | "tiktok" | "youtube";
  permalink: string;
  title: string | null;
  caption: string | null;
  thumbnail_url: string | null;
  published_at: string;
  story_id: string | null;
  part: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  metrics_at: string | null;
};

const VIDEO_COLUMNS =
  "id, network, permalink, title, caption, thumbnail_url, published_at, story_id, part, views, likes, comments, shares, saves, metrics_at";

export type EpisodeDecision = {
  pollId: string;
  question: string;
  status: Poll["status"];
  isOpen: boolean;
  winnerId: string | null;
  siteWeight: number;
  effectiveSiteWeight: number;
  totalVoters: number;
  totalInstagram: number;
  options: { id: string; label: string; share: number; siteShare: number | null; igShare: number | null }[];
};

export type Episode = { video: HubVideo; decision: EpisodeDecision | null; storyTitle: string | null };

/** Título curto do episódio: o do Hub ou a primeira linha da legenda. */
export function episodeTitle(v: Pick<HubVideo, "title" | "caption" | "part">): string {
  const base = v.title?.trim() || v.caption?.split("\n")[0]?.trim() || (v.part != null ? `Parte ${v.part}` : "Episódio");
  return base.length > 110 ? `${base.slice(0, 107)}…` : base;
}

async function decisionsFor(videoIds: string[]) {
  const map = new Map<string, EpisodeDecision>();
  if (videoIds.length === 0) return map;
  const supabase = await createClient();
  const { data: polls } = await supabase
    .from("mc_polls")
    .select("id, question, status, closes_at, winner_option_id, video_id, site_weight_pct")
    .in("video_id", videoIds)
    .neq("status", "rascunho");
  const list = (polls ?? []) as Pick<Poll, "id" | "question" | "status" | "closes_at" | "winner_option_id" | "video_id" | "site_weight_pct">[];
  if (list.length === 0) return map;

  const { data: options } = await supabase
    .from("mc_poll_options")
    .select("id, poll_id, label, description, instagram_votes, sort, hub_key")
    .in("poll_id", list.map((p) => p.id));
  const results = await Promise.all(list.map((p) => supabase.rpc("mc_poll_results", { p_poll: p.id })));

  list.forEach((p, i) => {
    const opts = ((options ?? []) as (PollOption & { poll_id: string })[]).filter((o) => o.poll_id === p.id);
    const built = buildTally(p, opts, (results[i].data as PollResult[] | null) ?? []);
    map.set(p.video_id!, {
      pollId: p.id,
      question: p.question,
      status: p.status,
      isOpen: p.status === "aberta" && (!p.closes_at || new Date(p.closes_at) > new Date()),
      winnerId: p.winner_option_id,
      siteWeight: built.summary.siteWeight,
      effectiveSiteWeight: built.summary.effectiveSiteWeight,
      totalVoters: built.summary.totalVoters,
      totalInstagram: built.summary.totalInstagram,
      options: built.options.map((o) => ({ id: o.id, label: o.label, share: o.share, siteShare: o.siteShare, igShare: o.igShare })),
    });
  });
  return map;
}

/** Todos os vídeos do Instagram, do mais novo para o mais antigo, com a decisão de cada um. */
export async function getEpisodes(opts: { limit?: number; page?: number; story?: string } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 60);
  const page = Math.max(opts.page ?? 1, 1);
  const supabase = await createClient();
  let q = supabase
    .from("mc_hub_videos")
    .select(VIDEO_COLUMNS, { count: "exact" })
    .eq("network", "instagram")
    .order("published_at", { ascending: false })
    .range((page - 1) * limit, page * limit - 1);
  if (opts.story) q = q.eq("story_id", opts.story);
  const [{ data, count }, stories] = await Promise.all([q, getStories()]);
  const videos = (data as HubVideo[] | null) ?? [];
  const decisions = await decisionsFor(videos.map((v) => v.id));
  const titles = new Map(stories.map((s) => [s.id, s.title]));
  return {
    total: count ?? videos.length,
    page,
    pages: Math.max(1, Math.ceil((count ?? videos.length) / limit)),
    episodes: videos.map<Episode>((v) => ({
      video: v,
      decision: decisions.get(v.id) ?? null,
      storyTitle: v.story_id ? titles.get(v.story_id) ?? null : null,
    })),
  };
}

/** Um episódio: o vídeo, a votação completa, o mesmo episódio nas outras redes e o capítulo para ler. */
export async function getEpisode(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("mc_hub_videos").select(VIDEO_COLUMNS).eq("id", id).maybeSingle();
  const video = data as HubVideo | null;
  if (!video) return null;

  const [poll, siblings, chapters, stories] = await Promise.all([
    getPollWithResults({ videoId: video.id }),
    video.story_id && video.part != null
      ? supabase
          .from("mc_hub_videos")
          .select(VIDEO_COLUMNS)
          .eq("story_id", video.story_id)
          .eq("part", video.part)
          .neq("id", video.id)
          .then((r) => (r.data as HubVideo[] | null) ?? [])
      : Promise.resolve([] as HubVideo[]),
    video.story_id ? getChapters(video.story_id) : Promise.resolve([]),
    getStories(),
  ]);

  const chapter = video.part != null ? chapters.find((c) => c.number === video.part) ?? null : null;
  const [prev, next] = await Promise.all([
    supabase
      .from("mc_hub_videos")
      .select("id")
      .eq("network", "instagram")
      .lt("published_at", video.published_at)
      .order("published_at", { ascending: false })
      .limit(1)
      .then((r) => (r.data?.[0]?.id as string | undefined) ?? null),
    supabase
      .from("mc_hub_videos")
      .select("id")
      .eq("network", "instagram")
      .gt("published_at", video.published_at)
      .order("published_at", { ascending: true })
      .limit(1)
      .then((r) => (r.data?.[0]?.id as string | undefined) ?? null),
  ]);

  return {
    video,
    poll,
    siblings,
    chapter,
    storyTitle: video.story_id ? stories.find((s) => s.id === video.story_id)?.title ?? null : null,
    prev,
    next,
  };
}

/** Episódio do Hub que corresponde a um capítulo (para mostrar a decisão no fim da leitura). */
export async function getEpisodeForChapter(storyId: string, part: number) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("mc_hub_videos")
    .select(VIDEO_COLUMNS)
    .eq("story_id", storyId)
    .eq("part", part)
    .eq("network", "instagram")
    .order("published_at", { ascending: false })
    .limit(1);
  const video = (data?.[0] as HubVideo | undefined) ?? null;
  if (!video) return null;
  const decisions = await decisionsFor([video.id]);
  return { video, decision: decisions.get(video.id) ?? null };
}
