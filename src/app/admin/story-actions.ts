"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { audit } from "@/lib/security";
import { supabaseUrl } from "@/lib/config";
import { toEmbedUrl, toInstagramEmbed } from "@/lib/embed";

const BUCKET = "quadros";

function back(path: string, msg: string): never {
  revalidatePath("/", "layout");
  redirect(`${path}?msg=${encodeURIComponent(msg)}`);
}

const uuid = z.string().uuid();
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .normalize("NFD")
  .transform((v) => v.replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""))
  .pipe(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Endereço inválido.").min(2).max(60));
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
const httpsUrl = z.string().trim().url().max(600).refine((u) => u.startsWith("https://"), "Use um link https.");
const brDateTime = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : new Date(`${v}:00-03:00`)))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "Data inválida");

function fd(formData: FormData) {
  return Object.fromEntries(formData) as Record<string, string>;
}

// ---------------- Histórias ----------------
const storySchema = z.object({
  id: slug,
  title: z.string().trim().min(2).max(80),
  synopsis: optionalText(600),
  cover_url: z.union([z.literal("").transform(() => null), httpsUrl]),
  status: z.enum(["em_andamento", "pausada", "concluida", "rascunho"]),
  sort: z.coerce.number().int().min(0).max(999).default(0),
});

export async function saveStory(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = storySchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/historias", parsed.error.issues[0]?.message ?? "Confira os campos da história.");
  const { error } = await createServiceClient().from("mc_stories").upsert(parsed.data, { onConflict: "id" });
  if (error) back("/admin/historias", "Erro ao salvar a história.");
  await audit("admin.story.save", { actor: admin.id, target: parsed.data.id });
  back("/admin/historias", `História "${parsed.data.title}" salva.`);
}

export async function deleteStory(formData: FormData) {
  const admin = await requireAdmin();
  const id = slug.safeParse(formData.get("id"));
  if (!id.success || formData.get("confirm") !== id.data) back("/admin/historias", "Para apagar, digite o endereço da história na confirmação.");
  await createServiceClient().from("mc_stories").delete().eq("id", id.data);
  await audit("admin.story.delete", { actor: admin.id, target: id.data });
  back("/admin/historias", "História apagada.");
}

// ---------------- Capítulos ----------------
const chapterSchema = z.object({
  story_id: slug,
  number: z.coerce.number().int().min(0).max(9999),
  title: optionalText(120),
  public_at: brDateTime,
  min_tier: z.coerce.number().int().min(0).max(9),
});

export async function createChapter(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = chapterSchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/historias", parsed.error.issues[0]?.message ?? "Confira os campos do capítulo.");
  const { public_at, ...rest } = parsed.data;
  const { data, error } = await createServiceClient()
    .from("mc_chapters")
    .insert({ ...rest, public_at: (public_at ?? new Date()).toISOString() })
    .select("id")
    .single();
  if (error) back("/admin/historias", error.code === "23505" ? "Já existe um capítulo com esse número." : "Erro ao criar o capítulo.");
  await audit("admin.chapter.create", { actor: admin.id, target: data.id });
  back(`/admin/historias/${data.id}`, "Capítulo criado. Agora adicione os quadros.");
}

export async function updateChapter(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const parsed = chapterSchema.omit({ story_id: true }).safeParse(fd(formData));
  if (!id.success || !parsed.success) back(`/admin/historias/${formData.get("id")}`, "Confira os campos do capítulo.");
  const { public_at, ...rest } = parsed.data;
  const { error } = await createServiceClient()
    .from("mc_chapters")
    .update({ ...rest, ...(public_at ? { public_at: public_at.toISOString() } : {}) })
    .eq("id", id.data);
  if (error) back(`/admin/historias/${id.data}`, error.code === "23505" ? "Já existe um capítulo com esse número." : "Erro ao salvar.");
  await audit("admin.chapter.update", { actor: admin.id, target: id.data });
  back(`/admin/historias/${id.data}`, "Capítulo atualizado.");
}

export async function deleteChapter(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("/admin/historias", "Id inválido.");
  const db = createServiceClient();
  const { data: files } = await db.storage.from(BUCKET).list(id.data, { limit: 1000 });
  if (files?.length) await db.storage.from(BUCKET).remove(files.map((f) => `${id.data}/${f.name}`));
  await db.from("mc_chapters").delete().eq("id", id.data);
  await audit("admin.chapter.delete", { actor: admin.id, target: id.data });
  back("/admin/historias", "Capítulo apagado (com os arquivos enviados).");
}

// ---------------- Quadros ----------------
const EFFECTS = ["surgir", "zoom", "tremor", "flash", "deslizar", "nenhum"] as const;

async function nextSort(chapterId: string) {
  const { data } = await createServiceClient()
    .from("mc_panels")
    .select("sort")
    .eq("chapter_id", chapterId)
    .order("sort", { ascending: false })
    .limit(1);
  return ((data?.[0]?.sort as number | undefined) ?? 0) + 10;
}

const panelUrlSchema = z
  .object({
    chapter_id: uuid,
    kind: z.enum(["imagem", "video", "instagram", "youtube"]),
    url: httpsUrl,
    caption: optionalText(400),
    effect: z.enum(EFFECTS),
  })
  .refine((v) => v.kind !== "instagram" || toInstagramEmbed(v.url) !== null, "Link do Instagram precisa ser de um post ou reels.")
  .refine((v) => v.kind !== "youtube" || toEmbedUrl(v.url) !== null, "Link do YouTube inválido.");

export async function addPanelByUrl(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = panelUrlSchema.safeParse(fd(formData));
  const chapter = String(formData.get("chapter_id") ?? "");
  if (!parsed.success) back(`/admin/historias/${chapter}`, parsed.error.issues[0]?.message ?? "Confira o quadro.");
  const { error } = await createServiceClient()
    .from("mc_panels")
    .insert({ ...parsed.data, sort: await nextSort(parsed.data.chapter_id) });
  if (error) back(`/admin/historias/${chapter}`, "Erro ao adicionar o quadro.");
  await audit("admin.panel.add", { actor: admin.id, target: parsed.data.chapter_id, meta: { kind: parsed.data.kind } });
  back(`/admin/historias/${chapter}`, "Quadro adicionado.");
}

const panelUpdate = z.object({
  id: uuid,
  chapter_id: uuid,
  caption: optionalText(400),
  effect: z.enum(EFFECTS),
});

export async function updatePanel(formData: FormData) {
  await requireAdmin();
  const parsed = panelUpdate.safeParse(fd(formData));
  if (!parsed.success) back(`/admin/historias/${formData.get("chapter_id")}`, "Confira o quadro.");
  const { id, chapter_id, ...rest } = parsed.data;
  await createServiceClient().from("mc_panels").update(rest).eq("id", id).eq("chapter_id", chapter_id);
  back(`/admin/historias/${chapter_id}`, "Quadro salvo.");
}

export async function movePanel(formData: FormData) {
  await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const chapterId = uuid.safeParse(formData.get("chapter_id"));
  const dir = formData.get("dir") === "up" ? -1 : 1;
  if (!id.success || !chapterId.success) back("/admin/historias", "Pedido inválido.");
  const db = createServiceClient();
  const { data } = await db.from("mc_panels").select("id, sort").eq("chapter_id", chapterId.data).order("sort").order("created_at");
  const list = (data ?? []) as { id: string; sort: number }[];
  const i = list.findIndex((p) => p.id === id.data);
  const j = i + dir;
  if (i >= 0 && j >= 0 && j < list.length) {
    [list[i], list[j]] = [list[j], list[i]];
    // renumera de 10 em 10 para sobrar espaço
    await Promise.all(list.map((p, k) => db.from("mc_panels").update({ sort: (k + 1) * 10 }).eq("id", p.id)));
  }
  back(`/admin/historias/${chapterId.data}`, "Ordem atualizada.");
}

export async function deletePanel(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const chapterId = uuid.safeParse(formData.get("chapter_id"));
  if (!id.success || !chapterId.success) back("/admin/historias", "Pedido inválido.");
  const db = createServiceClient();
  const { data: panel } = await db.from("mc_panels").select("url").eq("id", id.data).maybeSingle();
  await db.from("mc_panels").delete().eq("id", id.data);
  const prefix = `${supabaseUrl()}/storage/v1/object/public/${BUCKET}/`;
  if (panel?.url?.startsWith(prefix)) await db.storage.from(BUCKET).remove([panel.url.slice(prefix.length)]);
  await audit("admin.panel.delete", { actor: admin.id, target: id.data });
  back(`/admin/historias/${chapterId.data}`, "Quadro apagado.");
}

// ---------------- Envio de arquivos (direto do navegador para o Storage) ----------------
const MIME: Record<string, { ext: string; kind: "imagem" | "video" }> = {
  "image/jpeg": { ext: "jpg", kind: "imagem" },
  "image/png": { ext: "png", kind: "imagem" },
  "image/webp": { ext: "webp", kind: "imagem" },
  "image/gif": { ext: "gif", kind: "imagem" },
  "video/mp4": { ext: "mp4", kind: "video" },
  "video/webm": { ext: "webm", kind: "video" },
};
const MAX_BYTES = 50 * 1024 * 1024;

export type UploadTarget = { path: string; token: string; kind: "imagem" | "video"; name: string };

/** Gera um link assinado por arquivo. Só admin; tipo e tamanho conferidos aqui e no próprio Storage. */
export async function prepareUploads(
  chapterId: string,
  files: { name: string; type: string; size: number }[],
): Promise<{ targets?: UploadTarget[]; error?: string }> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(chapterId).success) return { error: "Capítulo inválido." };
  if (!Array.isArray(files) || files.length === 0 || files.length > 40) return { error: "Envie de 1 a 40 arquivos por vez." };
  const db = createServiceClient();
  const targets: UploadTarget[] = [];
  for (const f of files) {
    const info = MIME[f.type];
    if (!info) return { error: `"${String(f.name).slice(0, 40)}": use JPG, PNG, WEBP, GIF, MP4 ou WEBM.` };
    if (typeof f.size !== "number" || f.size <= 0 || f.size > MAX_BYTES) return { error: `"${String(f.name).slice(0, 40)}" passa de 50 MB.` };
    const path = `${chapterId}/${randomUUID()}.${info.ext}`;
    const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { error: "Não consegui preparar o envio. A pasta 'quadros' existe no Storage?" };
    targets.push({ path, token: data.token, kind: info.kind, name: String(f.name).slice(0, 80) });
  }
  await audit("admin.panel.upload_prepare", { actor: admin.id, target: chapterId, meta: { count: files.length } });
  return { targets };
}

/** Depois que os arquivos subiram, vira quadro do capítulo (na ordem enviada). */
export async function registerUploads(
  chapterId: string,
  items: { path: string; kind: "imagem" | "video" }[],
  effect: string,
): Promise<{ ok?: boolean; error?: string }> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(chapterId).success) return { error: "Capítulo inválido." };
  const fx = z.enum(EFFECTS).safeParse(effect);
  const pathRe = new RegExp(`^${chapterId}/[0-9a-f-]{36}\\.(jpg|png|webp|gif|mp4|webm)$`);
  const valid = (items ?? []).filter((it) => pathRe.test(it.path) && (it.kind === "imagem" || it.kind === "video"));
  if (valid.length === 0) return { error: "Nada para registrar." };
  const db = createServiceClient();
  let sort = await nextSort(chapterId);
  const rows = valid.map((it) => {
    const row = {
      chapter_id: chapterId,
      kind: it.kind,
      url: `${supabaseUrl()}/storage/v1/object/public/${BUCKET}/${it.path}`,
      effect: fx.success ? fx.data : "surgir",
      sort,
    };
    sort += 10;
    return row;
  });
  const { error } = await db.from("mc_panels").insert(rows);
  if (error) return { error: "Arquivos enviados, mas não consegui criar os quadros." };
  await audit("admin.panel.upload", { actor: admin.id, target: chapterId, meta: { count: rows.length } });
  revalidatePath(`/admin/historias/${chapterId}`);
  return { ok: true };
}
