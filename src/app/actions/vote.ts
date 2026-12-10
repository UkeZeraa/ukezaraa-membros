"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security";
import type { ActionState } from "@/components/form-bits";

const schema = z.object({ poll: z.string().uuid(), option: z.string().uuid() });

export async function voteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = schema.safeParse({ poll: formData.get("poll"), option: formData.get("option") });
  if (!parsed.success) return { error: "Escolha um dos caminhos." };

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: "Entre na sua conta para votar." };

  if (!(await rateLimit(`vote:${userData.user.id}`, 10, 60))) {
    return { error: "Calma! Espere um minuto antes de trocar o voto de novo." };
  }

  // Toda a regra (votação aberta, e-mail confirmado, peso do plano) roda no banco.
  const { error } = await supabase.rpc("mc_cast_vote", { p_poll: parsed.data.poll, p_option: parsed.data.option });
  if (error) {
    const msg = error.message;
    if (msg.includes("confirme")) return { error: "Confirme seu e-mail para votar. O link está na sua caixa de entrada." };
    if (msg.includes("encerrada")) return { error: "Essa votação já foi encerrada." };
    if (msg.includes("bloqueada")) return { error: "Sua conta está bloqueada." };
    return { error: "Não foi possível registrar o voto. Tente de novo." };
  }

  revalidatePath("/");
  revalidatePath("/membros");
  revalidatePath("/episodios", "layout");
  return { ok: true, message: "Voto registrado. Ele já entrou na conta da decisão; dá para trocar enquanto a votação estiver aberta." };
}
