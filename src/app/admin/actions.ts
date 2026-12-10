"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { audit } from "@/lib/security";
import { toEmbedUrl } from "@/lib/embed";
import { closeOtherOpenPolls, closePoll } from "@/lib/polls";

function back(path: string, msg: string): never {
  revalidatePath("/", "layout");
  redirect(`${path}?msg=${encodeURIComponent(msg)}`);
}

const uuid = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));
/** datetime-local vem sem fuso; tratamos como horário de Brasília. */
const brDateTime = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : new Date(`${v}:00-03:00`)))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), "Data inválida");

function fd(formData: FormData) {
  return Object.fromEntries(formData) as Record<string, string>;
}

// ---------------- Novidades ----------------
const postSchema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().min(1).max(8000),
  kind: z.enum(["novidade", "historia", "crescimento", "bastidores"]),
  min_tier: z.coerce.number().int().min(0).max(9),
  pinned: z.string().optional().transform((v) => v === "on"),
  published_at: brDateTime,
});

export async function createPost(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = postSchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/conteudo", "Confira título e texto da novidade.");
  const { published_at, ...rest } = parsed.data;
  const { data, error } = await createServiceClient()
    .from("mc_posts")
    .insert({ ...rest, published_at: (published_at ?? new Date()).toISOString() })
    .select("id")
    .single();
  if (error) back("/admin/conteudo", "Erro ao salvar a novidade.");
  await audit("admin.post.create", { actor: admin.id, target: data.id });
  back("/admin/conteudo", "Novidade publicada.");
}

export async function deletePost(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("/admin/conteudo", "Id inválido.");
  await createServiceClient().from("mc_posts").delete().eq("id", id.data);
  await audit("admin.post.delete", { actor: admin.id, target: id.data });
  back("/admin/conteudo", "Novidade apagada.");
}

// ---------------- Vídeos ----------------
const videoSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: optionalText(1000),
  series: optionalText(60),
  episode_label: optionalText(40),
  embed_url: z.string().trim().url().refine((u) => toEmbedUrl(u) !== null, "Use link do YouTube, Vimeo ou Google Drive."),
  public_at: brDateTime.refine((d) => d !== null, "Informe quando o vídeo fica público."),
  min_tier: z.coerce.number().int().min(0).max(9),
});

export async function createVideo(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = videoSchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/conteudo", parsed.error.issues[0]?.message ?? "Confira os campos do vídeo.");
  const { public_at, ...rest } = parsed.data;
  const { data, error } = await createServiceClient()
    .from("mc_videos")
    .insert({ ...rest, public_at: public_at!.toISOString() })
    .select("id")
    .single();
  if (error) back("/admin/conteudo", "Erro ao salvar o vídeo.");
  await audit("admin.video.create", { actor: admin.id, target: data.id });
  back("/admin/conteudo", "Vídeo cadastrado.");
}

export async function deleteVideo(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("/admin/conteudo", "Id inválido.");
  await createServiceClient().from("mc_videos").delete().eq("id", id.data);
  await audit("admin.video.delete", { actor: admin.id, target: id.data });
  back("/admin/conteudo", "Vídeo apagado.");
}

// ---------------- Crescimento do canal ----------------
const intOrNull = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : Number(v.replace(/\D/g, ""))))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0), "Número inválido");

const statSchema = z.object({
  recorded_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  instagram_followers: intOrNull,
  tiktok_followers: intOrNull,
  youtube_subscribers: intOrNull,
  note: optionalText(200),
});

export async function upsertChannelStat(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = statSchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/conteudo", "Confira a data e os números.");
  await createServiceClient().from("mc_channel_stats").upsert(parsed.data, { onConflict: "recorded_on" });
  await audit("admin.stats.upsert", { actor: admin.id, target: parsed.data.recorded_on });
  back("/admin/conteudo", "Números do canal salvos.");
}

// ---------------- Votações ----------------
const pollSchema = z.object({
  series: z.string().trim().min(1).max(60),
  episode_label: z.string().trim().min(1).max(40),
  question: z.string().trim().min(3).max(160),
  closes_at: brDateTime,
  status: z.enum(["rascunho", "aberta"]),
  a_label: z.string().trim().min(1).max(80),
  a_description: optionalText(300),
  b_label: z.string().trim().min(1).max(80),
  b_description: optionalText(300),
});

export async function createPoll(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = pollSchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/votacoes", "Preencha a pergunta e os dois caminhos.");
  const p = parsed.data;
  const db = createServiceClient();
  if (p.status === "aberta") {
    // Só uma votação aberta por vez: as anteriores fecham sozinhas (com vencedor).
    await closeOtherOpenPolls(db);
  }
  const { data: poll, error } = await db
    .from("mc_polls")
    .insert({
      series: p.series,
      episode_label: p.episode_label,
      question: p.question,
      status: p.status,
      closes_at: p.closes_at?.toISOString() ?? null,
    })
    .select("id")
    .single();
  if (error || !poll) back("/admin/votacoes", "Erro ao criar a votação.");
  await db.from("mc_poll_options").insert([
    { poll_id: poll.id, label: p.a_label, description: p.a_description, sort: 0 },
    { poll_id: poll.id, label: p.b_label, description: p.b_description, sort: 1 },
  ]);
  await audit("admin.poll.create", { actor: admin.id, target: poll.id });
  back("/admin/votacoes", "Votação criada.");
}

export async function updateInstagramVotes(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("option_id"));
  const votes = z.coerce.number().int().min(0).max(10_000_000).safeParse(formData.get("instagram_votes"));
  if (!id.success || !votes.success) back("/admin/votacoes", "Número inválido.");
  await createServiceClient().from("mc_poll_options").update({ instagram_votes: votes.data }).eq("id", id.data);
  await audit("admin.poll.ig_votes", { actor: admin.id, target: id.data, meta: { votes: votes.data } });
  back("/admin/votacoes", "Votos do Instagram atualizados.");
}

export async function setPollStatus(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const status = z.enum(["aberta", "encerrada", "rascunho"]).safeParse(formData.get("status"));
  if (!id.success || !status.success) back("/admin/votacoes", "Pedido inválido.");
  const db = createServiceClient();

  let winner: string | null = null;
  if (status.data === "encerrada") {
    // Vencedor pela regra combinada: site (com peso) + Instagram, misturados pelo peso do site.
    winner = await closePoll(db, id.data);
  } else {
    if (status.data === "aberta") await closeOtherOpenPolls(db, id.data);
    await db.from("mc_polls").update({ status: status.data, winner_option_id: null }).eq("id", id.data);
  }
  await audit("admin.poll.status", { actor: admin.id, target: id.data, meta: { status: status.data, winner } });
  back("/admin/votacoes", status.data === "encerrada" ? (winner ? "Votação encerrada com vencedor." : "Votação encerrada empatada.") : "Status atualizado.");
}

export async function updatePollWeight(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const weight = z.coerce.number().int().min(0).max(100).safeParse(formData.get("site_weight_pct"));
  const back_to = formData.get("back") === "hub" ? "/admin/hub" : "/admin/votacoes";
  if (!id.success || !weight.success) back(back_to, "Peso inválido (0 a 100).");
  await createServiceClient().from("mc_polls").update({ site_weight_pct: weight.data }).eq("id", id.data);
  await audit("admin.poll.weight", { actor: admin.id, target: id.data, meta: { weight: weight.data } });
  back(back_to, `O site agora vale ${weight.data}% nessa decisão.`);
}

export async function deletePoll(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("/admin/votacoes", "Id inválido.");
  await createServiceClient().from("mc_polls").delete().eq("id", id.data);
  await audit("admin.poll.delete", { actor: admin.id, target: id.data });
  back("/admin/votacoes", "Votação apagada.");
}

// ---------------- Metas ----------------
const goalSchema = z.object({
  title: z.string().trim().min(3).max(100),
  description: optionalText(500),
  metric: z.enum(["seguidores_instagram", "curtidas_episodio", "apoiadores", "outra"]),
  current_value: z.coerce.number().int().min(0),
  target_value: z.coerce.number().int().min(1),
  reward: optionalText(200),
  sort: z.coerce.number().int().min(0).max(999).default(0),
});

export async function createGoal(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = goalSchema.safeParse(fd(formData));
  if (!parsed.success) back("/admin/votacoes", "Confira os campos da meta.");
  const { data, error } = await createServiceClient().from("mc_goals").insert(parsed.data).select("id").single();
  if (error) back("/admin/votacoes", "Erro ao criar a meta.");
  await audit("admin.goal.create", { actor: admin.id, target: data.id });
  back("/admin/votacoes", "Meta criada.");
}

export async function updateGoal(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const current = z.coerce.number().int().min(0).safeParse(formData.get("current_value"));
  const status = z.enum(["ativa", "batida", "arquivada"]).safeParse(formData.get("status"));
  if (!id.success || !current.success || !status.success) back("/admin/votacoes", "Confira o valor da meta.");
  await createServiceClient()
    .from("mc_goals")
    .update({ current_value: current.data, status: status.data, updated_at: new Date().toISOString() })
    .eq("id", id.data);
  await audit("admin.goal.update", { actor: admin.id, target: id.data, meta: { current: current.data, status: status.data } });
  back("/admin/votacoes", "Meta atualizada.");
}

// ---------------- Ideias ----------------
const ideaUpdate = z.object({
  id: uuid,
  status: z.enum(["enviada", "em_analise", "aprovada", "usada", "recusada"]),
  credited_as: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/^@/, ""))
    .refine((v) => v === "" || /^[a-z0-9_.]{1,30}$/.test(v), "@ inválido")
    .transform((v) => (v === "" ? null : v)),
  used_in: optionalText(120),
  admin_note: optionalText(500),
});

export async function updateIdea(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = ideaUpdate.safeParse(fd(formData));
  if (!parsed.success) back("/admin/ideias", parsed.error.issues[0]?.message ?? "Confira os campos.");
  const { id, ...rest } = parsed.data;
  await createServiceClient().from("mc_ideas").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", id);
  await audit("admin.idea.update", { actor: admin.id, target: id, meta: { status: rest.status } });
  back("/admin/ideias", "Ideia atualizada.");
}

// ---------------- Membros ----------------
export async function setBan(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const banned = formData.get("banned") === "true";
  const reason = optionalText(200).safeParse(formData.get("reason") ?? "");
  if (!id.success || !reason.success) back("/admin/membros", "Pedido inválido.");
  if (id.data === admin.id) back("/admin/membros", "Você não pode bloquear a própria conta.");
  const db = createServiceClient();
  await db.from("mc_profiles").update({ banned, ban_reason: banned ? reason.data : null }).eq("id", id.data);
  if (banned) {
    // Derruba as sessões abertas da conta bloqueada.
    await db.auth.admin.signOut(id.data, "global").catch(() => undefined);
  }
  await audit(banned ? "admin.member.ban" : "admin.member.unban", { actor: admin.id, target: id.data, meta: { reason: reason.data } });
  back("/admin/membros", banned ? "Conta bloqueada." : "Conta desbloqueada.");
}

export async function grantPlan(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const planId = z.string().regex(/^[a-z0-9_-]{2,40}$/).safeParse(formData.get("plan"));
  const days = z.coerce.number().int().min(1).max(366).safeParse(formData.get("days"));
  if (!id.success || !planId.success || !days.success) back("/admin/membros", "Confira plano e dias.");
  const db = createServiceClient();
  const { data: plan } = await db.from("mc_plans").select("id, tier").eq("id", planId.data).maybeSingle();
  if (!plan) back("/admin/membros", "Plano não encontrado.");
  const { data: current } = await db.from("mc_memberships").select("expires_at").eq("user_id", id.data).maybeSingle();
  const base = current && new Date(current.expires_at) > new Date() ? new Date(current.expires_at) : new Date();
  const expires = new Date(base.getTime() + days.data * 24 * 60 * 60 * 1000);
  await db.from("mc_memberships").upsert({
    user_id: id.data,
    plan_id: plan.id,
    tier: plan.tier,
    expires_at: expires.toISOString(),
    updated_at: new Date().toISOString(),
  });
  await audit("admin.member.grant", { actor: admin.id, target: id.data, meta: { plan: plan.id, days: days.data } });
  back("/admin/membros", "Plano liberado.");
}
