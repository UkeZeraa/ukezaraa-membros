"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { audit, rateLimit } from "@/lib/security";
import type { ActionState } from "@/components/form-bits";

const ideaSchema = z.object({
  kind: z.enum(["ideia", "roteiro", "personagem", "historia"]),
  title: z.string().trim().min(3, "Dê um título com pelo menos 3 letras.").max(100),
  body: z.string().trim().min(20, "Conte um pouco mais: pelo menos 20 caracteres.").max(6000, "Máximo de 6.000 caracteres."),
});

export async function submitIdeaAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer("/membros/ideias");
  if (String(formData.get("website") ?? "") !== "") return { ok: true, message: "Ideia enviada." };

  const parsed = ideaSchema.safeParse({
    kind: formData.get("kind"),
    title: formData.get("title"),
    body: formData.get("body"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os campos." };

  if (!(await rateLimit(`idea:${viewer.id}`, 3, 10 * 60))) {
    return { error: "Você mandou várias ideias seguidas. Espere uns minutos." };
  }

  // O banco também limita por dia, confere e-mail e bloqueio (trigger mc_ideas_guard).
  const supabase = await createClient();
  const { error } = await supabase.from("mc_ideas").insert(parsed.data);
  if (error) {
    if (error.message.includes("limite")) return { error: "Você chegou no limite de ideias de hoje. Volte amanhã!" };
    if (error.message.includes("confirme")) return { error: "Confirme seu e-mail para enviar ideias." };
    return { error: "Não foi possível enviar agora. Tente de novo." };
  }

  await audit("idea.submitted", { actor: viewer.id, meta: { kind: parsed.data.kind } });
  revalidatePath("/membros/ideias");
  return { ok: true, message: "Ideia enviada! Você acompanha o status logo abaixo.", nonce: Date.now() };
}

const profileSchema = z.object({
  display_name: z.string().trim().min(1, "Digite um nome.").max(40),
  instagram: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => v.replace(/^@/, ""))
    .refine((v) => v === "" || /^[a-z0-9_.]{1,30}$/.test(v), "Esse @ do Instagram não parece válido."),
});

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer("/membros/perfil");
  const parsed = profileSchema.safeParse({ display_name: formData.get("display_name"), instagram: formData.get("instagram") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  if (!(await rateLimit(`profile:${viewer.id}`, 10, 60 * 60))) return { error: "Muitas alterações seguidas. Tente mais tarde." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("mc_profiles")
    .update({ display_name: parsed.data.display_name, instagram: parsed.data.instagram || null })
    .eq("id", viewer.id);
  if (error) return { error: "Não foi possível salvar." };

  revalidatePath("/", "layout");
  return { ok: true, message: "Perfil salvo." };
}
