import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicSupabaseConfig } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { QuizRoom, type QuizState } from "./quiz-room";

export const metadata: Metadata = { title: "Arena do Quiz", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) notFound();

  const supabase = await createClient();
  const { data: room } = await supabase.from("mc_game_rooms").select("id").eq("code", code).maybeSingle();
  if (!room) notFound();
  const { data: state } = await supabase.rpc("mc_quiz_state", { p_room: room.id });
  if (!state) notFound();

  return <QuizRoom sb={publicSupabaseConfig()} initial={state as QuizState} />;
}
