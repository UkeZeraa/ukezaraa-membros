import { NextResponse, type NextRequest } from "next/server";
import { verifyWebhookSignature } from "@/lib/mercadopago";
import { syncProviderPayment } from "@/lib/payments";
import { audit, rateLimit } from "@/lib/security";

/**
 * Notificações do Mercado Pago.
 * 1. Confere a assinatura secreta (x-signature).
 * 2. Ignora o corpo e busca o pagamento direto na API do Mercado Pago.
 * 3. Libera o plano de forma idempotente.
 */
export async function POST(request: NextRequest) {
  if (!(await rateLimit("webhook:mp", 600, 60))) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  const raw = await request.text();
  if (raw.length > 20_000) return NextResponse.json({ ok: false }, { status: 413 });

  let body: { type?: string; action?: string; data?: { id?: string | number } } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    body = {};
  }

  const dataId = request.nextUrl.searchParams.get("data.id") ?? (body.data?.id != null ? String(body.data.id) : null);
  const type = request.nextUrl.searchParams.get("type") ?? body.type;

  const valid = verifyWebhookSignature({
    signatureHeader: request.headers.get("x-signature"),
    requestId: request.headers.get("x-request-id"),
    dataId,
  });

  if (!valid) {
    await audit("webhook.bad_signature", { meta: { type, dataId: dataId?.slice(0, 40) } });
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  if (type !== "payment" || !dataId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const result = await syncProviderPayment(dataId);
  // 200 mesmo quando o pagamento não é nosso, para o Mercado Pago parar de reenviar.
  return NextResponse.json({ ok: true, result });
}
