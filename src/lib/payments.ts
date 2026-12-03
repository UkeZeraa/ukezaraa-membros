import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { getPayment, mapStatus, searchPaymentsByReference } from "@/lib/mercadopago";
import { audit } from "@/lib/security";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Busca o pagamento direto na API do Mercado Pago (nunca confia no que chegou
 * no corpo do webhook) e atualiza o nosso banco. Seguro chamar várias vezes.
 */
export async function syncProviderPayment(providerPaymentId: string): Promise<"approved" | "pending" | "rejected" | "cancelled" | "refunded" | "unknown"> {
  const mp = await getPayment(providerPaymentId);
  if (!mp) return "unknown";

  const db = createServiceClient();
  const cols = "id, user_id, amount_cents, status, pack_id, method, provider_payment_id";
  let { data: row } = await db.from("mc_payments").select(cols).eq("provider_payment_id", String(mp.id)).maybeSingle();

  // Cartão (Checkout Pro): o id do pagamento só nasce quando a pessoa paga, então
  // achamos a cobrança pela nossa referência. Cada tentativa no cartão tem um id;
  // uma tentativa recusada antiga nunca derruba uma aprovada.
  if (!row && mp.external_reference && UUID.test(mp.external_reference)) {
    const { data: byRef } = await db.from("mc_payments").select(cols).eq("id", mp.external_reference).maybeSingle();
    if (byRef && byRef.method === "card" && byRef.status !== "approved") {
      const novo = mapStatus(mp.status);
      if (!byRef.provider_payment_id || novo === "approved" || novo === "pending") {
        await db.from("mc_payments").update({ provider_payment_id: String(mp.id) }).eq("id", byRef.id).neq("status", "approved");
        row = { ...byRef, provider_payment_id: String(mp.id) };
      } else {
        return novo;
      }
    }
  }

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

  // No cartão a pessoa pode tentar de novo depois de uma recusa: a cobrança continua aberta.
  if (row.method === "card" && (status === "rejected" || status === "cancelled")) return status;

  if (status !== "pending" && row.status !== status) {
    await db.from("mc_payments").update({ status }).eq("id", row.id);
    if (status === "refunded" && row.status === "approved") {
      if (row.pack_id) {
        // Estorno de Cérebros: tira o que foi creditado (o saldo pode ficar negativo).
        await db.rpc("zz_revoke_pack", { p_payment: row.id });
      } else {
        // Estorno ou chargeback: o plano pago com esse Pix acaba agora.
        await db.from("mc_memberships").update({ expires_at: new Date().toISOString() }).eq("user_id", row.user_id);
      }
    }
    await audit(`payment.${status}`, { actor: row.user_id, target: row.id, meta: { provider_id: mp.id } });
  }
  return status;
}

/**
 * Plano B do cartão: se o webhook atrasar, procura no Mercado Pago os pagamentos
 * feitos para essa cobrança e sincroniza (aprovado primeiro).
 */
export async function syncByReference(paymentId: string) {
  const lista = await searchPaymentsByReference(paymentId);
  const ordem = ["approved", "pending", "in_process", "authorized", "refunded", "charged_back"];
  lista.sort((a, b) => ordem.indexOf(a.status) - ordem.indexOf(b.status));
  for (const p of lista.slice(0, 3)) {
    const r = await syncProviderPayment(String(p.id));
    if (r === "approved" || r === "refunded") return r;
  }
  return "pending" as const;
}
