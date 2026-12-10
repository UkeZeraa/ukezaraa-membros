"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/security";
import { createServiceClient } from "@/lib/supabase/server";

const PATH = "/admin/hub";

function back(msg: string): never {
  revalidatePath("/", "layout");
  redirect(`${PATH}?msg=${encodeURIComponent(msg)}`);
}

const uuid = z.string().uuid();
const storyId = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .refine((v) => v === null || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v), "história inválida");
const part = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 9999), "parte inválida");

/** Liga o vídeo a uma história e a uma parte (capítulo) e esconde/mostra no site. */
export async function updateHubVideo(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const s = storyId.safeParse(formData.get("story_id") ?? "");
  const p = part.safeParse(formData.get("part") ?? "");
  if (!id.success || !s.success || !p.success) back("Confira a história e o número da parte.");
  const hidden = formData.get("hidden") === "on";
  const db = createServiceClient();
  const { error } = await db
    .from("mc_hub_videos")
    .update({ story_id: s.data, part: p.data, hidden, updated_at: new Date().toISOString() })
    .eq("id", id.data);
  if (error) back("Não consegui salvar (a história existe?).");

  // A votação do vídeo passa a mostrar o nome da história e a parte certa.
  if (s.data || p.data !== null) {
    const { data: story } = s.data ? await db.from("mc_stories").select("title").eq("id", s.data).maybeSingle() : { data: null };
    const patch: Record<string, string> = {};
    if (story?.title) patch.series = String(story.title).slice(0, 60);
    if (p.data !== null) patch.episode_label = `Parte ${p.data}`;
    if (Object.keys(patch).length) await db.from("mc_polls").update(patch).eq("video_id", id.data);
  }
  await audit("admin.hub.video", { actor: admin.id, target: id.data, meta: { story: s.data, part: p.data, hidden } });
  back("Episódio atualizado.");
}

/** Liga de uma vez todos os vídeos sem história a uma história. */
export async function linkOrphansToStory(formData: FormData) {
  const admin = await requireAdmin();
  const s = storyId.safeParse(formData.get("story_id") ?? "");
  if (!s.success || !s.data) back("Escolha a história.");
  const db = createServiceClient();
  const { data, error } = await db.from("mc_hub_videos").update({ story_id: s.data }).is("story_id", null).select("id");
  if (error) back("Não consegui ligar os vídeos.");
  const ids = (data ?? []).map((r) => r.id as string);
  const { data: story } = await db.from("mc_stories").select("title").eq("id", s.data).maybeSingle();
  if (ids.length && story?.title) {
    await db.from("mc_polls").update({ series: String(story.title).slice(0, 60) }).in("video_id", ids);
  }
  await audit("admin.hub.link_orphans", { actor: admin.id, meta: { story: s.data, count: ids.length } });
  back(`${ids.length} vídeos ligados à história.`);
}
