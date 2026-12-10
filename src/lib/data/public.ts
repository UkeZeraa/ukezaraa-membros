import "server-only";
import { createClient } from "@/lib/supabase/server";
import { tally, type Tally, type TallyOption } from "@/lib/decision";

export type Poll = {
  id: string;
  series: string;
  episode_label: string;
  question: string;
  status: "aberta" | "encerrada" | "rascunho";
  closes_at: string | null;
  winner_option_id: string | null;
  created_at: string;
  video_id: string | null;
  site_weight_pct: number;
  source: "painel" | "hub";
};

export type PollOption = { id: string; label: string; description: string | null; instagram_votes: number; sort: number; hub_key: string | null };
export type PollResult = { option_id: string; voters: number; weighted: number; instagram_votes: number };

export type PollWithResults = {
  poll: Poll;
  options: (PollOption & TallyOption)[];
  tally: Omit<Tally, "options">;
  totalVoters: number;
  myOptionId: string | null;
  isOpen: boolean;
};

const POLL_COLUMNS = "id, series, episode_label, question, status, closes_at, winner_option_id, created_at, video_id, site_weight_pct, source";

/** Junta opções + votos do site + votos do Instagram e calcula a decisão. */
export function buildTally(poll: Pick<Poll, "site_weight_pct">, options: PollOption[], results: PollResult[]) {
  const byId = new Map(results.map((r) => [r.option_id, r]));
  const sorted = [...options].sort((a, b) => a.sort - b.sort);
  const t = tally(
    sorted.map((o) => {
      const r = byId.get(o.id);
      return { id: o.id, voters: Number(r?.voters ?? 0), weighted: Number(r?.weighted ?? 0), instagram_votes: o.instagram_votes };
    }),
    poll.site_weight_pct,
  );
  const { options: tallied, ...summary } = t;
  return { options: sorted.map((o, i) => ({ ...o, ...tallied[i] })), summary };
}

export async function getPollWithResults(opts: { pollId?: string; videoId?: string } = {}): Promise<PollWithResults | null> {
  const supabase = await createClient();

  let query = supabase.from("mc_polls").select(POLL_COLUMNS).neq("status", "rascunho");
  if (opts.pollId) query = query.eq("id", opts.pollId);
  else if (opts.videoId) query = query.eq("video_id", opts.videoId);
  else query = query.order("status", { ascending: true }).order("created_at", { ascending: false });
  const { data: polls } = await query.limit(1);
  const poll = polls?.[0] as Poll | undefined;
  if (!poll) return null;

  const [{ data: options }, { data: results }, { data: userData }] = await Promise.all([
    supabase.from("mc_poll_options").select("id, label, description, instagram_votes, sort, hub_key").eq("poll_id", poll.id).order("sort"),
    supabase.rpc("mc_poll_results", { p_poll: poll.id }),
    supabase.auth.getUser(),
  ]);

  let myOptionId: string | null = null;
  if (userData.user) {
    const { data: vote } = await supabase
      .from("mc_votes")
      .select("option_id")
      .eq("poll_id", poll.id)
      .eq("user_id", userData.user.id)
      .maybeSingle();
    myOptionId = vote?.option_id ?? null;
  }

  const built = buildTally(poll, (options as PollOption[] | null) ?? [], (results as PollResult[] | null) ?? []);
  const isOpen = poll.status === "aberta" && (!poll.closes_at || new Date(poll.closes_at) > new Date());

  return {
    poll,
    options: built.options,
    tally: built.summary,
    totalVoters: built.summary.totalVoters,
    myOptionId,
    isOpen,
  };
}

export type Goal = {
  id: string;
  title: string;
  description: string | null;
  metric: string;
  current_value: number;
  target_value: number;
  reward: string | null;
  status: "ativa" | "batida" | "arquivada";
};

export type PublicStats = { members: number; supporters: number; ideas_used: number };

export async function getGoalsAndStats() {
  const supabase = await createClient();
  const [{ data: goals }, { data: stats }, { data: growth }] = await Promise.all([
    supabase.from("mc_goals").select("*").order("status").order("sort").order("created_at"),
    supabase.rpc("mc_public_stats"),
    supabase.from("mc_channel_stats").select("recorded_on, instagram_followers, tiktok_followers, youtube_subscribers, note").order("recorded_on", { ascending: false }).limit(12),
  ]);
  const s = (Array.isArray(stats) ? stats[0] : stats) as PublicStats | undefined;
  const publicStats: PublicStats = {
    members: Number(s?.members ?? 0),
    supporters: Number(s?.supporters ?? 0),
    ideas_used: Number(s?.ideas_used ?? 0),
  };
  // Meta de apoiadores usa o número real, calculado pelo banco.
  const resolvedGoals = ((goals as Goal[] | null) ?? []).map((g) =>
    g.metric === "apoiadores" ? { ...g, current_value: publicStats.supporters } : g,
  );
  return {
    goals: resolvedGoals,
    stats: publicStats,
    growth: ((growth ?? []) as {
      recorded_on: string;
      instagram_followers: number | null;
      tiktok_followers: number | null;
      youtube_subscribers: number | null;
      note: string | null;
    }[]).reverse(),
  };
}

export type Post = {
  id: string;
  title: string;
  body: string;
  kind: string;
  min_tier: number;
  pinned: boolean;
  published_at: string;
};

export async function getPosts(limit = 10) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("mc_posts")
    .select("id, title, body, kind, min_tier, pinned, published_at")
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(limit);
  return (data as Post[] | null) ?? [];
}

export type Plan = {
  id: string;
  name: string;
  tier: number;
  price_cents: number;
  duration_days: number;
  vote_weight: number;
  early_hours: number;
  perks: string[];
};

export async function getPlans() {
  const supabase = await createClient();
  const { data } = await supabase.from("mc_plans").select("id, name, tier, price_cents, duration_days, vote_weight, early_hours, perks").order("sort");
  return (data as Plan[] | null) ?? [];
}

export type InfluenceRow = { rank: number; username: string; display_name: string | null; points: number; level: number; council: boolean };

/** Os mais influentes do mês (público: só @ e pontos). */
export async function getTopInfluence(limit = 5) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("mc_influence_board", { p_limit: limit });
  return (data as InfluenceRow[] | null) ?? [];
}
