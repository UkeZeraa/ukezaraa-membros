"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { audit } from "@/lib/security";

function back(path: string, msg: string): never {
  revalidatePath(path);
  redirect(`${path}?msg=${encodeURIComponent(msg)}`);
}

const uuid = z.string().uuid();
const messageId = z.coerce.number().int().positive();

function stripAccents(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// ---------------- Chat ----------------
export async function hideMessage(formData: FormData) {
  const admin = await requireAdmin();
  const id = messageId.safeParse(formData.get("id"));
  if (!id.success) back("/admin/comunidade", "Mensagem inválida.");
  await createServiceClient().rpc("mc_hide_message_internal", { p_id: id.data, p_reason: "moderação" });
  await audit("admin.chat.hide", { actor: admin.id, target: String(id.data) });
  back("/admin/comunidade", "Mensagem removida.");
}

export async function dismissReports(formData: FormData) {
  const admin = await requireAdmin();
  const id = messageId.safeParse(formData.get("id"));
  if (!id.success) back("/admin/comunidade", "Mensagem inválida.");
  await createServiceClient().from("mc_chat_reports").delete().eq("message_id", id.data);
  await audit("admin.chat.dismiss", { actor: admin.id, target: String(id.data) });
  back("/admin/comunidade", "Denúncias arquivadas. A mensagem continua no chat.");
}

export async function muteUser(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("user_id"));
  const minutes = z.coerce.number().int().min(0).max(60 * 24 * 365).safeParse(formData.get("minutes"));
  if (!id.success || !minutes.success) back("/admin/comunidade", "Pedido inválido.");
  if (id.data === admin.id) back("/admin/comunidade", "Você não pode se silenciar.");
  await createServiceClient()
    .from("mc_profiles")
    .update({ muted_until: minutes.data === 0 ? null : new Date(Date.now() + minutes.data * 60_000).toISOString() })
    .eq("id", id.data)
    .neq("role", "admin");
  await audit("admin.chat.mute", { actor: admin.id, target: id.data, meta: { minutes: minutes.data } });
  back("/admin/comunidade", minutes.data === 0 ? "Silêncio retirado." : "Membro silenciado no chat.");
}

const wordSchema = z
  .string()
  .transform(stripAccents)
  .refine((v) => /^[a-z]{2,30}( [a-z]{2,30}){0,2}$/.test(v), "Use só letras (até 3 palavras), sem números ou símbolos.");

export async function addBlockedWord(formData: FormData) {
  const admin = await requireAdmin();
  const word = wordSchema.safeParse(formData.get("word") ?? "");
  if (!word.success) back("/admin/comunidade", word.error.issues[0]?.message ?? "Palavra inválida.");
  await createServiceClient().from("mc_blocked_words").upsert({ word: word.data });
  await audit("admin.chat.block_word", { actor: admin.id, target: word.data });
  back("/admin/comunidade", `"${word.data}" bloqueada no chat.`);
}

export async function removeBlockedWord(formData: FormData) {
  const admin = await requireAdmin();
  const word = z.string().max(100).safeParse(formData.get("word"));
  if (!word.success) back("/admin/comunidade", "Palavra inválida.");
  await createServiceClient().from("mc_blocked_words").delete().eq("word", word.data);
  await audit("admin.chat.unblock_word", { actor: admin.id, target: word.data });
  back("/admin/comunidade", `"${word.data}" liberada.`);
}

// ---------------- Quiz ----------------
const optionText = z.string().trim().max(80);
const questionSchema = z
  .object({
    prompt: z.string().trim().min(5, "Pergunta curta demais.").max(240),
    topic: z.string().trim().max(40).transform((v) => (v === "" ? null : v)),
    o0: optionText,
    o1: optionText,
    o2: optionText,
    o3: optionText,
    correct: z.coerce.number().int().min(0).max(3),
  })
  .transform((v) => {
    const all = [v.o0, v.o1, v.o2, v.o3];
    const options = all.filter((o) => o !== "");
    // a certa precisa continuar apontando para o mesmo texto depois de tirar os vazios
    const correct = options.indexOf(all[v.correct]);
    return { prompt: v.prompt, topic: v.topic, options, correct };
  })
  .refine((v) => v.options.length >= 2, "Preencha pelo menos 2 respostas.")
  .refine((v) => v.correct >= 0 && all_unique(v.options), "Marque uma resposta certa que esteja preenchida (e sem repetir respostas).");

function all_unique(list: string[]) {
  return new Set(list.map((x) => x.toLowerCase())).size === list.length;
}

export async function createQuestion(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = questionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) back("/admin/jogos", parsed.error.issues[0]?.message ?? "Confira a pergunta.");
  const { data, error } = await createServiceClient().from("mc_quiz_questions").insert(parsed.data).select("id").single();
  if (error) back("/admin/jogos", "Erro ao salvar a pergunta.");
  await audit("admin.quiz.create", { actor: admin.id, target: data.id });
  back("/admin/jogos", "Pergunta adicionada ao quiz.");
}

export async function toggleQuestion(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  const active = formData.get("active") === "true";
  if (!id.success) back("/admin/jogos", "Id inválido.");
  await createServiceClient().from("mc_quiz_questions").update({ active }).eq("id", id.data);
  await audit("admin.quiz.toggle", { actor: admin.id, target: id.data, meta: { active } });
  back("/admin/jogos", active ? "Pergunta ativada." : "Pergunta desativada.");
}

export async function deleteQuestion(formData: FormData) {
  const admin = await requireAdmin();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) back("/admin/jogos", "Id inválido.");
  const db = createServiceClient();
  // Partida em andamento usando a pergunta: só desativa, para não quebrar o jogo.
  const { count } = await db
    .from("mc_game_rooms")
    .select("id", { count: "exact", head: true })
    .eq("status", "playing")
    .contains("question_ids", [id.data]);
  if ((count ?? 0) > 0) {
    await db.from("mc_quiz_questions").update({ active: false }).eq("id", id.data);
    back("/admin/jogos", "Ela está numa partida agora: foi desativada. Apague depois.");
  }
  await db.from("mc_quiz_questions").delete().eq("id", id.data);
  await audit("admin.quiz.delete", { actor: admin.id, target: id.data });
  back("/admin/jogos", "Pergunta apagada.");
}

// ---------------- Palavra do Oráculo ----------------
export async function addWords(formData: FormData) {
  const admin = await requireAdmin();
  const raw = String(formData.get("words") ?? "").slice(0, 20000);
  const rows: { word: string; hint: string | null }[] = [];
  const bad: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [w, ...rest] = line.split(";");
    const word = stripAccents(w ?? "");
    const hint = rest.join(";").trim().slice(0, 120) || null;
    if (/^[a-z]{5}$/.test(word)) rows.push({ word, hint });
    else bad.push(line.trim().slice(0, 20));
  }
  if (rows.length === 0) back("/admin/jogos", "Nenhuma palavra válida (precisa ter exatamente 5 letras).");
  const { error } = await createServiceClient().from("mc_word_bank").upsert(rows, { onConflict: "word", ignoreDuplicates: true });
  if (error) back("/admin/jogos", "Erro ao salvar as palavras.");
  await audit("admin.word.add", { actor: admin.id, meta: { count: rows.length } });
  back("/admin/jogos", `${rows.length} palavra(s) adicionada(s).${bad.length ? ` Ignoradas: ${bad.slice(0, 5).join(", ")}` : ""}`);
}

export async function toggleWord(formData: FormData) {
  const admin = await requireAdmin();
  const word = z.string().regex(/^[a-z]{5}$/).safeParse(formData.get("word"));
  const active = formData.get("active") === "true";
  if (!word.success) back("/admin/jogos", "Palavra inválida.");
  await createServiceClient().from("mc_word_bank").update({ active }).eq("word", word.data);
  await audit("admin.word.toggle", { actor: admin.id, target: word.data, meta: { active } });
  back("/admin/jogos", active ? "Palavra ativada." : "Palavra desativada.");
}

// ---------------- Pontos ----------------
export async function adjustPoints(formData: FormData) {
  const admin = await requireAdmin();
  const username = z.string().trim().toLowerCase().transform((v) => v.replace(/^@/, "")).pipe(z.string().regex(/^[a-z0-9_.]{3,24}$/)).safeParse(formData.get("username"));
  const amount = z.coerce.number().int().min(-5000).max(5000).refine((n) => n !== 0).safeParse(formData.get("amount"));
  const note = z.string().trim().min(3, "Escreva o motivo.").max(120).safeParse(formData.get("note"));
  if (!username.success || !amount.success) back("/admin/jogos", "Confira o @ e a quantidade (diferente de zero).");
  if (!note.success) back("/admin/jogos", "Escreva o motivo do ajuste.");
  const db = createServiceClient();
  const { data: prof } = await db.from("mc_profiles").select("id").eq("username", username.data).maybeSingle();
  if (!prof) back("/admin/jogos", "Membro não encontrado.");
  const { error } = await db.rpc("mc_award", {
    p_uid: prof.id,
    p_amount: amount.data,
    p_source: "ajuste",
    p_ref: `adm-${Date.now()}`,
    p_note: note.data,
    p_check: false,
  });
  if (error) back("/admin/jogos", "Erro ao ajustar pontos.");
  await audit("admin.points.adjust", { actor: admin.id, target: prof.id, meta: { amount: amount.data, note: note.data } });
  back("/admin/jogos", `Ajuste de ${amount.data} ponto(s) para @${username.data}.`);
}
