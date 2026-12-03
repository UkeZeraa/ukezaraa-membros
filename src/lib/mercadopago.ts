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

/**
 * Cobrança por cartão (Checkout Pro): o Mercado Pago mostra a página de pagamento
 * dele, então o número do cartão nunca passa pelo nosso site. Devolve o link.
 */
export async function createCardCheckout(input: {
  paymentId: string;
  amountCents: number;
  title: string;
  payerEmail: string;
  returnPath: string;
  expiresAt: Date;
}): Promise<{ id: string; init_point: string }> {
  const back = `${env.siteUrl}${input.returnPath}`;
  const res = await fetch(`${API}/checkout/preferences`, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${env.mercadoPagoAccessToken}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": input.paymentId,
    },
    body: JSON.stringify({
      items: [{ id: input.paymentId, title: input.title, quantity: 1, unit_price: input.amountCents / 100, currency_id: "BRL" }],
      payer: { email: input.payerEmail },
      external_reference: input.paymentId,
      notification_url: `${env.siteUrl}/api/webhooks/mercadopago`,
      back_urls: { success: back, pending: back, failure: back },
      auto_return: "approved",
      // só cartão (crédito/débito), à vista: o Pix tem botão próprio
      payment_methods: {
        excluded_payment_types: [{ id: "ticket" }, { id: "bank_transfer" }, { id: "atm" }],
        installments: 1,
      },
      statement_descriptor: "UKEZARAA",
      expires: true,
      expiration_date_to: mpDate(input.expiresAt),
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Mercado Pago recusou o checkout (${res.status}): ${text.slice(0, 300)}`);
  }
  const json = (await res.json()) as { id: string; init_point: string };
  if (!json.init_point?.startsWith("https://")) throw new Error("Mercado Pago não devolveu o link do checkout");
  return json;
}

/** Pagamentos feitos para uma referência nossa (o mais recente primeiro). */
export async function searchPaymentsByReference(reference: string): Promise<MpPayment[]> {
  if (!/^[0-9a-f-]{36}$/i.test(reference)) return [];
  try {
    const url = `${API}/v1/payments/search?sort=date_created&criteria=desc&external_reference=${encodeURIComponent(reference)}`;
    const res = await fetch(url, { cache: "no-store", headers: { Authorization: `Bearer ${env.mercadoPagoAccessToken}` } });
    if (!res.ok) return [];
    const json = (await res.json()) as { results?: MpPayment[] };
    return json.results ?? [];
  } catch {
    return [];
  }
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
