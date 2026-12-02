import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

const API = "https://api.mercadopago.com";

export type MpPayment = {
  id: number;
  status: "pending" | "approved" | "authorized" | "in_process" | "in_mediation" | "rejected" | "cancelled" | "refunded" | "charged_back";
  transaction_amount: number;
  currency_id: string;
  external_reference: string | null;
  date_of_expiration?: string | null;
  point_of_interaction?: {
    transaction_data?: {
      qr_code?: string;
      qr_code_base64?: string;
      ticket_url?: string;
    };
  };
};

/** Data no formato que o Mercado Pago aceita, no fuso de Brasília. */
function mpDate(date: Date): string {
  const local = new Date(date.getTime() - 3 * 60 * 60 * 1000);
  return local.toISOString().replace("Z", "-03:00");
}

export async function createPixPayment(input: {
  paymentId: string;
  amountCents: number;
  description: string;
  payerEmail: string;
  expiresAt: Date;
}): Promise<MpPayment> {
  const res = await fetch(`${API}/v1/payments`, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${env.mercadoPagoAccessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": input.paymentId,
    },
    body: JSON.stringify({
      transaction_amount: input.amountCents / 100,
      description: input.description,
      payment_method_id: "pix",
      external_reference: input.paymentId,
      notification_url: `${env.siteUrl}/api/webhooks/mercadopago`,
      date_of_expiration: mpDate(input.expiresAt),
      payer: { email: input.payerEmail },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Mercado Pago recusou a cobrança (${res.status}): ${text.slice(0, 300)}`);
  }
  return (await res.json()) as MpPayment;
}

export async function getPayment(id: string): Promise<MpPayment | null> {
  if (!/^\d{1,20}$/.test(id)) return null;
  try {
    const res = await fetch(`${API}/v1/payments/${id}`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${env.mercadoPagoAccessToken}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as MpPayment;
  } catch {
    return null;
  }
}

/**
 * Confere a assinatura x-signature do webhook.
 * Manifesto oficial: id:{data.id};request-id:{x-request-id};ts:{ts};
 */
export function verifyWebhookSignature(opts: {
  signatureHeader: string | null;
  requestId: string | null;
  dataId: string | null;
}): boolean {
  const { signatureHeader, requestId, dataId } = opts;
  if (!signatureHeader || !dataId) return false;

  const parts = Object.fromEntries(
    signatureHeader.split(",").map((part) => {
      const [k, ...v] = part.trim().split("=");
      return [k, v.join("=")];
    }),
  );
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^[a-f0-9]{64}$/i.test(v1)) return false;

  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  let manifest = `id:${id};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;

  let secret: string;
  try {
    secret = env.mercadoPagoWebhookSecret;
  } catch {
    return false;
  }
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(v1, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Converte o status do Mercado Pago para o nosso. */
export function mapStatus(status: MpPayment["status"]): "pending" | "approved" | "rejected" | "cancelled" | "refunded" {
  switch (status) {
    case "approved":
      return "approved";
    case "rejected":
      return "rejected";
    case "cancelled":
      return "cancelled";
    case "refunded":
    case "charged_back":
      return "refunded";
    default:
      return "pending";
  }
}
