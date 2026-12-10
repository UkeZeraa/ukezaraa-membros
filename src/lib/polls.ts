import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildTally, type Poll, type PollOption, type PollResult } from "@/lib/data/public";

type Db = SupabaseClient;

/** Resultado atual de uma votação (com o cliente service_role). */
export async function pollTally(db: Db, pollId: string) {
  const [{ data: poll }, { data: options }, { data: results }] = await Promise.all([
    db.from("mc_polls").select("id, status, site_weight_pct, winner_option_id").eq("id", pollId).maybeSingle(),
    db.from("mc_poll_options").select("id, label, description, instagram_votes, sort, hub_key").eq("poll_id", pollId).order("sort"),
    db.rpc("mc_poll_results", { p_poll: pollId }),
  ]);
  if (!poll) return null;
  const built = buildTally(
    poll as Pick<Poll, "site_weight_pct">,
    (options as PollOption[] | null) ?? [],
    (results as PollResult[] | null) ?? [],
  );
  return { poll: poll as Pick<Poll, "id" | "status" | "site_weight_pct" | "winner_option_id">, ...built };
}

/** Encerra a votação e grava o vencedor pela regra combinada (site + Instagram). */
export async function closePoll(db: Db, pollId: string) {
  const t = await pollTally(db, pollId);
  const winner = t?.summary.leaderId ?? null;
  await db.from("mc_polls").update({ status: "encerrada", winner_option_id: winner }).eq("id", pollId);
  return winner;
}

/** Só uma votação aberta por vez: fecha as outras (com vencedor) antes de abrir esta. */
export async function closeOtherOpenPolls(db: Db, exceptId?: string) {
  let q = db.from("mc_polls").select("id").eq("status", "aberta");
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q;
  for (const p of (data ?? []) as { id: string }[]) {
    await closePoll(db, p.id);
  }
}
