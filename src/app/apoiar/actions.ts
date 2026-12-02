"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { createPixPayment } from "@/lib/mercadopago";
import { audit, clientIp, rateLimit } from "@/lib/security";
import type { ActionState } from "@/components/form-bits";

const PIX_MINUTES = 30;

export async function createPixAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer("/apoiar");
  if (!viewer.emailConfirmed || !viewer.email) {
    return { error: "Confirme seu e-mail antes de apoiar. O link está na sua caixa de entrada." };
  }

  const planId = z.string().regex(/^[a-z0-9_-]{2,40}$/).safeParse(formData.get("plan"));
  if (!planId.success) return { error: "Escolha um plano." };

  const ip = await clientIp();
  const [userOk, ipOk] = await Promise.all([
    rateLimit(`pix:user:${viewer.id}`, 5, 60 * 60),
    rateLimit(`pix:ip:${ip}`, 15, 60 * 60),
  ]);
  if (!userOk || !ipOk) return { error: "Muitas cobranças geradas em pouco tempo. Espere um pouco e tente de novo." };

  const supabase = await createClient();
  const { data: plan } = await supabase
    .from("mc_plans")
    .select("id, name, tier, price_cents")
    .eq("id", planId.data)
    .maybeSingle();
  if (!plan) return { error: "Esse plano não está disponível." };

  if (viewer.tier > plan.tier) {
    return { error: `Você já tem um plano maior ativo. Renove o seu plano atual ou espere ele acabar.` };
  }

  const db = createServiceClient();

  // Reaproveita um Pix ainda válido do mesmo plano em vez de gerar outro.
  const { data: pending } = await db
    .from("mc_payments")
    .select("id")
    .eq("user_id", viewer.id)
    .eq("plan_id", plan.id)
    .eq("status", "pending")
    .gt("expires_at", new Date(Date.now() + 5 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (pending) redirect(`/apoiar/pix/${pending.id}`);

  const paymentId = randomUUID();
  const expiresAt = new Date(Date.now() + PIX_MINUTES * 60 * 1000);

  const { error: insertError } = await db.from("mc_payments").insert({
    id: paymentId,
    user_id: viewer.id,
    plan_id: plan.id,
    amount_cents: plan.price_cents,
    status: "pending",
    expires_at: expiresAt.toISOString(),
  });
  if (insertError) return { error: "Não foi possível gerar o Pix agora. Tente de novo." };

  try {
    const mp = await createPixPayment({
      paymentId,
      amountCents: plan.price_cents,
      description: `Conselho UkeZaraa · plano ${plan.name}`,
      payerEmail: viewer.email,
      expiresAt,
    });
    const tx = mp.point_of_interaction?.transaction_data;
    await db
      .from("mc_payments")
      .update({
        provider_payment_id: String(mp.id),
        qr_code: tx?.qr_code ?? null,
        qr_code_base64: tx?.qr_code_base64 ?? null,
      })
      .eq("id", paymentId);
    await audit("payment.created", { actor: viewer.id, target: paymentId, meta: { plan: plan.id, provider_id: mp.id } });
  } catch (err) {
    await db.from("mc_payments").update({ status: "error" }).eq("id", paymentId);
    await audit("payment.create_failed", { actor: viewer.id, target: paymentId, meta: { error: String(err).slice(0, 300) } });
    return { error: "O Mercado Pago não gerou o Pix agora. Tente de novo em alguns minutos." };
  }

  redirect(`/apoiar/pix/${paymentId}`);
}
