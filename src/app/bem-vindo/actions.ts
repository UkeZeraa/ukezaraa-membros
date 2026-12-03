"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/security";
import type { ActionState } from "@/components/form-bits";

export type OnboardingState = (ActionState & { fields?: Record<string, string> }) | undefined;

const schema = z.object({
  username: z.string().trim().toLowerCase().transform((v) => v.replace(/^@/, "")).pipe(
    z.string().regex(/^[a-z0-9_.]{3,24}$/, "O @ precisa ter de 3 a 24 caracteres: letras, números, ponto ou _."),
  ),
  display_name: z.string().trim().min(1, "Digite um nome.").max(40),
  instagram: z.string().trim().max(31),
  terms: z.literal("on", { error: "Aceite os termos para continuar." }),
  age: z.literal("on", { error: "Confirme a idade ou a autorização do responsável." }),
});

export async function completeOnboardingAction(_prev: OnboardingState, formData: FormData): Promise<OnboardingState> {
  await requireViewer("/bem-vindo");
  // devolve o que foi digitado para o formulário não apagar tudo quando dá erro
  const fields = Object.fromEntries(
    ["username", "display_name", "instagram", "terms", "age"].map((k) => [k, String(formData.get(k) ?? "").slice(0, 60)]),
  );
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os campos.", fields, nonce: Date.now() };

  const supabase = await createClient();
  const { error } = await supabase.rpc("mc_complete_onboarding", {
    p_username: parsed.data.username,
    p_display_name: parsed.data.display_name,
    p_instagram: parsed.data.instagram,
  });
  if (error) {
    if (error.code === "P0001") return { error: error.message.charAt(0).toUpperCase() + error.message.slice(1) + ".", fields, nonce: Date.now() };
    return { error: "Não foi possível salvar agora. Tente de novo.", fields, nonce: Date.now() };
  }
  redirect(safeNextPath(formData.get("next")));
}
