import { NextResponse, type NextRequest } from "next/server";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { syncByReference, syncProviderPayment } from "@/lib/payments";
import { rateLimit } from "@/lib/security";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Consulta o status do Pix do próprio usuário (a página fica perguntando enquanto espera). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id inválido" }, { status: 400 });

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });

  if (!(await rateLimit(`pixstatus:${userData.user.id}`, 40, 60))) {
    return NextResponse.json({ status: "pending" }, { status: 429 });
  }

  // RLS garante que só o dono enxerga o pagamento.
  const { data: payment } = await supabase
    .from("mc_payments")
    .select("id, status, provider_payment_id, expires_at, created_at, method")
    .eq("id", id)
    .maybeSingle();
  if (!payment) return NextResponse.json({ error: "não encontrado" }, { status: 404 });

  let status: string = payment.status;

  // Plano B caso o webhook atrase: confere direto no Mercado Pago, no máximo a cada 10s.
  if (status === "pending" && payment.method === "card" && (await rateLimit(`pixsync:${payment.id}`, 1, 10))) {
    // cartão: pode ter várias tentativas; procura pela nossa referência
    const synced = await syncByReference(payment.id);
    if (synced !== "pending") status = synced;
  } else if (status === "pending" && payment.provider_payment_id && (await rateLimit(`pixsync:${payment.id}`, 1, 10))) {
    const synced = await syncProviderPayment(payment.provider_payment_id);
    if (synced !== "unknown") status = synced;
  }

  if (status === "pending" && payment.expires_at && new Date(payment.expires_at) < new Date(Date.now() - 60_000)) {
    await createServiceClient().from("mc_payments").update({ status: "expired" }).eq("id", payment.id).eq("status", "pending");
    status = "expired";
  }

  return NextResponse.json({ status }, { headers: { "Cache-Control": "no-store" } });
}
