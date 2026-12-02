import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Poll = {
  id: string;
  series: string;
  episode_label: string;
  question: string;
  status: "aberta" | "encerrada" | "rascunho";
  closes_at: string | null;
  winner_option_id: string | null;
  created_at: string;
};

export type PollOption = { id: string; label: string; description: string | null; instagram_votes: number; sort: number };
export type PollResult = { option_id: string; voters: number; weighted: number; instagram_votes: number };

export type PollWithResults = {
  poll: Poll;
  options: (PollOption & { voters: number; weighted: number; total: number; share: number })[];
  totalVoters: number;
  myOptionId: string | null;
  isOpen: boolean;
};

export async function getPollWithResults(pollId?: string): Promise<PollWithResults | null> {
  const supabase = await createClient();

  let query = supabase.from("mc_polls").select("*").neq("status", "rascunho");
  query = pollId ? query.eq("id", pollId) : query.order("status", { ascending: true }).order("created_at", { ascending: false });
  const { data: polls } = await query.limit(1);
  const poll = polls?.[0] as Poll | undefined;
  if (!poll) return null;

  const [{ data: options }, { data: results }, { data: userData }] = await Promise.all([
    supabase.from("mc_poll_options").select("id, label, description, instagram_votes, sort").eq("poll_id", poll.id).order("sort"),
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

  const byId = new Map((results as PollResult[] | null ?? []).map((r) => [r.option_id, r]));
  const merged = ((options as PollOption[] | null) ?? []).map((o) => {
    const r = byId.get(o.id);
    const weighted = Number(r?.weighted ?? 0);
    return { ...o, voters: Number(r?.voters ?? 0), weighted, total: weighted + o.instagram_votes, share: 0 };
  });
  const grand = merged.reduce((s, o) => s + o.total, 0);
  merged.forEach((o) => (o.share = grand > 0 ? Math.round((o.total / grand) * 100) : 50));
  if (grand > 0 && merged.length === 2) merged[1].share = 100 - merged[0].share;

  const isOpen = poll.status === "aberta" && (!poll.closes_at || new Date(poll.closes_at) > new Date());

  return {
    poll,
    options: merged,
    totalVoters: merged.reduce((s, o) => s + o.voters, 0),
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
