"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { createCardCheckout, createPixPayment } from "@/lib/mercadopago";
import { audit, clientIp, rateLimit } from "@/lib/security";
import { MOEDA } from "@/lib/zumbi";
import type { ActionState } from "@/components/form-bits";

const PIX_MINUTES = 30;
const CARD_HOURS = 24;
const PAGINA = "/membros/jogos/zumbi/cerebros";

/** Compra de um pacote de Cérebros com Pix ou cartão (Mercado Pago). */
export async function buyPackAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer(PAGINA);
  if (!viewer.emailConfirmed || !viewer.email) {
    return { error: "Confirme seu e-mail antes de comprar. O link está na sua caixa de entrada." };
  }

  const packId = z.string().regex(/^[a-z0-9_-]{2,40}$/).safeParse(formData.get("pack"));
  const method = z.enum(["pix", "card"]).safeParse(formData.get("method"));
  if (!packId.success || !method.success) return { error: "Escolha um pacote." };

  const ip = await clientIp();
  const [userOk, ipOk] = await Promise.all([
    rateLimit(`pix:user:${viewer.id}`, 5, 60 * 60),
    rateLimit(`pix:ip:${ip}`, 15, 60 * 60),
  ]);
  if (!userOk || !ipOk) return { error: "Muitas cobranças geradas em pouco tempo. Espere um pouco e tente de novo." };

  const supabase = await createClient();
  const { data: pack } = await supabase
    .from("zz_credit_packs")
    .select("id, name, cerebros, bonus, price_cents")
    .eq("id", packId.data)
    .maybeSingle();
  if (!pack) return { error: "Esse pacote não está disponível." };

  const db = createServiceClient();

  // Reaproveita uma cobrança ainda válida do mesmo pacote e do mesmo jeito.
  const { data: pending } = await db
    .from("mc_payments")
    .select("id")
    .eq("user_id", viewer.id)
    .eq("pack_id", pack.id)
    .eq("method", method.data)
    .eq("status", "pending")
    .gt("expires_at", new Date(Date.now() + 5 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (pending && method.data === "pix") redirect(`${PAGINA}/pagar/${pending.id}`);

  const paymentId = randomUUID();
  const expiresAt = new Date(Date.now() + (method.data === "pix" ? PIX_MINUTES * 60 * 1000 : CARD_HOURS * 3600 * 1000));
  const total = pack.cerebros + pack.bonus;
  const descricao = `Apocalipse Z · ${total} ${MOEDA.nome}`;

  const { error: insertError } = await db.from("mc_payments").insert({
    id: paymentId,
    user_id: viewer.id,
    pack_id: pack.id,
    method: method.data,
    amount_cents: pack.price_cents,
    status: "pending",
    expires_at: expiresAt.toISOString(),
  });
  if (insertError) return { error: "Não foi possível gerar a cobrança agora. Tente de novo." };

  let checkoutUrl: string | null = null;
  try {
    if (method.data === "pix") {
      const mp = await createPixPayment({ paymentId, amountCents: pack.price_cents, description: descricao, payerEmail: viewer.email, expiresAt });
      const tx = mp.point_of_interaction?.transaction_data;
      await db
        .from("mc_payments")
        .update({ provider_payment_id: String(mp.id), qr_code: tx?.qr_code ?? null, qr_code_base64: tx?.qr_code_base64 ?? null })
        .eq("id", paymentId);
      await audit("payment.created", { actor: viewer.id, target: paymentId, meta: { pack: pack.id, method: "pix", provider_id: mp.id } });
    } else {
      const pref = await createCardCheckout({
        paymentId,
        amountCents: pack.price_cents,
        title: descricao,
        payerEmail: viewer.email,
        returnPath: `${PAGINA}/pagar/${paymentId}`,
        expiresAt,
      });
      checkoutUrl = pref.init_point;
      await audit("payment.created", { actor: viewer.id, target: paymentId, meta: { pack: pack.id, method: "card", preference: pref.id } });
    }
  } catch (err) {
    await db.from("mc_payments").update({ status: "error" }).eq("id", paymentId);
    await audit("payment.create_failed", { actor: viewer.id, target: paymentId, meta: { error: String(err).slice(0, 300) } });
    return { error: "O Mercado Pago não gerou a cobrança agora. Tente de novo em alguns minutos." };
  }

  // Cartão: a pessoa paga na página do próprio Mercado Pago e volta para cá.
  redirect(checkoutUrl ?? `${PAGINA}/pagar/${paymentId}`);
}
