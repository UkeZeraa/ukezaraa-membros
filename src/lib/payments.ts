import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { getPayment, mapStatus } from "@/lib/mercadopago";
import { audit } from "@/lib/security";

/**
 * Busca o pagamento direto na API do Mercado Pago (nunca confia no que chegou
 * no corpo do webhook) e atualiza o nosso banco. Seguro chamar várias vezes.
 */
export async function syncProviderPayment(providerPaymentId: string): Promise<"approved" | "pending" | "rejected" | "cancelled" | "refunded" | "unknown"> {
  const mp = await getPayment(providerPaymentId);
  if (!mp) return "unknown";

  const db = createServiceClient();
  const { data: row } = await db
    .from("mc_payments")
    .select("id, user_id, amount_cents, status")
    .eq("provider_payment_id", String(mp.id))
    .maybeSingle();

  if (!row) return "unknown";

  // O pagamento precisa bater com o que nós criamos.
  const amountCents = Math.round(mp.transaction_amount * 100);
  if (mp.external_reference !== row.id || mp.currency_id !== "BRL" || amountCents !== row.amount_cents) {
    await audit("payment.mismatch", {
      actor: row.user_id,
      target: row.id,
      meta: { provider_id: mp.id, amount: amountCents, ref: mp.external_reference, currency: mp.currency_id },
    });
    await db.from("mc_payments").update({ status: "error" }).eq("id", row.id).neq("status", "approved");
    return "unknown";
  }

  const status = mapStatus(mp.status);

  if (status === "approved") {
    const { error } = await db.rpc("mc_activate_payment", {
      p_provider_payment_id: String(mp.id),
      p_amount_cents: amountCents,
    });
    if (error) {
      await audit("payment.activate_failed", { actor: row.user_id, target: row.id, meta: { error: error.message } });
      return "unknown";
    }
    return "approved";
  }

  if (status !== "pending" && row.status !== status) {
    await db.from("mc_payments").update({ status }).eq("id", row.id);
    if (status === "refunded" && row.status === "approved") {
      // Estorno ou chargeback: o plano pago com esse Pix acaba agora.
      await db.from("mc_memberships").update({ expires_at: new Date().toISOString() }).eq("user_id", row.user_id);
    }
    await audit(`payment.${status}`, { actor: row.user_id, target: row.id, meta: { provider_id: mp.id } });
  }
  return status;
}
