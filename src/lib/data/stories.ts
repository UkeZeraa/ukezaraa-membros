import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Story = {
  id: string;
  title: string;
  synopsis: string | null;
  cover_url: string | null;
  status: "em_andamento" | "pausada" | "concluida";
  sort: number;
};

export type ChapterRow = {
  id: string;
  number: number;
  title: string | null;
  public_at: string;
  min_tier: number;
  open: boolean;
  read: boolean;
  panels: number;
};

export type ChapterInfo = {
  id: string;
  story_id: string;
  story_title: string;
  number: number;
  title: string | null;
  public_at: string;
  min_tier: number;
  open: boolean;
  prev: number | null;
  next: number | null;
  reactions: Record<string, number>;
  my_reaction: string | null;
  read: boolean;
};

export type Panel = {
  id: string;
  sort: number;
  kind: "imagem" | "video" | "instagram" | "youtube";
  url: string;
  caption: string | null;
  effect: "surgir" | "zoom" | "tremor" | "flash" | "deslizar" | "nenhum";
};

export const STORY_STATUS: Record<string, string> = {
  em_andamento: "Em andamento",
  pausada: "Pausada",
  concluida: "Concluída",
};

export async function getStories() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("mc_stories")
    .select("id, title, synopsis, cover_url, status, sort")
    .order("sort")
    .order("created_at", { ascending: false });
  return (data as Story[] | null) ?? [];
}

export async function getStory(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("mc_stories").select("id, title, synopsis, cover_url, status, sort").eq("id", id).maybeSingle();
  return (data as Story | null) ?? null;
}

export async function getChapters(storyId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("mc_story_chapters", { p_story: storyId });
  return (data as ChapterRow[] | null) ?? [];
}

/** Histórias com os capítulos (para a vitrine). */
export async function getStoriesWithChapters() {
  const stories = await getStories();
  const chapters = await Promise.all(stories.map((s) => getChapters(s.id)));
  return stories.map((s, i) => ({ story: s, chapters: chapters[i] }));
}

export async function getChapter(storyId: string, number: number) {
  const supabase = await createClient();
  const { data: info } = await supabase.rpc("mc_chapter_info", { p_story: storyId, p_number: number });
  if (!info) return null;
  const chapter = info as ChapterInfo;
  let panels: Panel[] = [];
  if (chapter.open) {
    const { data } = await supabase
      .from("mc_panels")
      .select("id, sort, kind, url, caption, effect")
      .eq("chapter_id", chapter.id)
      .order("sort")
      .order("created_at");
    panels = (data as Panel[] | null) ?? [];
  }
  return { chapter, panels };
}

export type ContinueRow = { story_id: string; story_title: string; cover_url: string | null; last_number: number; next_number: number | null; read_at: string };

export async function getContinueReading() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("mc_continue_reading");
  return ((data as ContinueRow[] | null) ?? []).sort((a, b) => b.read_at.localeCompare(a.read_at));
}
