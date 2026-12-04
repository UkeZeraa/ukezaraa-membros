import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Viewer } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { createCardCheckout, createPixPayment } from "@/lib/mercadopago";
import { audit, clientIp, rateLimit } from "@/lib/security";
import { MOEDA } from "@/lib/zumbi";

/**
 * Gera a cobrança de um pacote de Cérebros (Pix ou cartão no Mercado Pago).
 * Usada pela página de compra do site e pela recarga de dentro do jogo.
 */

const PIX_MINUTES = 30;
const CARD_HOURS = 24;
export const PAGINA_CEREBROS = "/membros/jogos/zumbi/cerebros";

export const pedidoSchema = z.object({
  pack: z.string().regex(/^[a-z0-9_-]{2,40}$/),
  method: z.enum(["pix", "card"]),
});

export type Cobranca =
  | { ok: true; paymentId: string; method: "pix" | "card"; total: number; amountCents: number; qrCode: string | null; qrCodeBase64: string | null; checkoutUrl: string | null }
  | { ok: false; error: string };

export async function criarCobrancaPacote(viewer: Viewer, pedido: z.infer<typeof pedidoSchema>): Promise<Cobranca> {
  if (viewer.profile.banned) return { ok: false, error: "Conta bloqueada." };
  if (!viewer.emailConfirmed || !viewer.email) {
    return { ok: false, error: "Confirme seu e-mail antes de comprar. O link está na sua caixa de entrada." };
  }

  const ip = await clientIp();
  const [userOk, ipOk] = await Promise.all([
    rateLimit(`pix:user:${viewer.id}`, 5, 60 * 60),
    rateLimit(`pix:ip:${ip}`, 15, 60 * 60),
  ]);
  if (!userOk || !ipOk) return { ok: false, error: "Muitas cobranças geradas em pouco tempo. Espere um pouco e tente de novo." };

  const supabase = await createClient();
  const { data: pack } = await supabase
    .from("zz_credit_packs")
    .select("id, name, cerebros, bonus, price_cents")
    .eq("id", pedido.pack)
    .maybeSingle();
  if (!pack) return { ok: false, error: "Esse pacote não está disponível." };
  const total = pack.cerebros + pack.bonus;

  const db = createServiceClient();

  // Reaproveita um Pix ainda válido do mesmo pacote (não gera cobrança repetida).
  if (pedido.method === "pix") {
    const { data: pending } = await db
      .from("mc_payments")
      .select("id, qr_code, qr_code_base64")
      .eq("user_id", viewer.id)
      .eq("pack_id", pack.id)
      .eq("method", "pix")
      .eq("status", "pending")
      .gt("expires_at", new Date(Date.now() + 5 * 60 * 1000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pending?.qr_code) {
      return { ok: true, paymentId: pending.id, method: "pix", total, amountCents: pack.price_cents, qrCode: pending.qr_code, qrCodeBase64: pending.qr_code_base64, checkoutUrl: null };
    }
  }

  const paymentId = randomUUID();
  const expiresAt = new Date(Date.now() + (pedido.method === "pix" ? PIX_MINUTES * 60 * 1000 : CARD_HOURS * 3600 * 1000));
  const descricao = `Apocalipse Z · ${total} ${MOEDA.nome}`;

  const { error: insertError } = await db.from("mc_payments").insert({
    id: paymentId,
    user_id: viewer.id,
    pack_id: pack.id,
    method: pedido.method,
    amount_cents: pack.price_cents,
    status: "pending",
    expires_at: expiresAt.toISOString(),
  });
  if (insertError) return { ok: false, error: "Não foi possível gerar a cobrança agora. Tente de novo." };

  try {
    if (pedido.method === "pix") {
      const mp = await createPixPayment({ paymentId, amountCents: pack.price_cents, description: descricao, payerEmail: viewer.email, expiresAt });
      const tx = mp.point_of_interaction?.transaction_data;
      const qrCode = tx?.qr_code ?? null;
      const qrCodeBase64 = tx?.qr_code_base64 ?? null;
      await db.from("mc_payments").update({ provider_payment_id: String(mp.id), qr_code: qrCode, qr_code_base64: qrCodeBase64 }).eq("id", paymentId);
      await audit("payment.created", { actor: viewer.id, target: paymentId, meta: { pack: pack.id, method: "pix", provider_id: mp.id } });
      return { ok: true, paymentId, method: "pix", total, amountCents: pack.price_cents, qrCode, qrCodeBase64, checkoutUrl: null };
    }
    const pref = await createCardCheckout({
      paymentId,
      amountCents: pack.price_cents,
      title: descricao,
      payerEmail: viewer.email,
      returnPath: `${PAGINA_CEREBROS}/pagar/${paymentId}`,
      expiresAt,
    });
    await audit("payment.created", { actor: viewer.id, target: paymentId, meta: { pack: pack.id, method: "card", preference: pref.id } });
    return { ok: true, paymentId, method: "card", total, amountCents: pack.price_cents, qrCode: null, qrCodeBase64: null, checkoutUrl: pref.init_point };
  } catch (err) {
    await db.from("mc_payments").update({ status: "error" }).eq("id", paymentId);
    await audit("payment.create_failed", { actor: viewer.id, target: paymentId, meta: { error: String(err).slice(0, 300) } });
    return { ok: false, error: "O Mercado Pago não gerou a cobrança agora. Tente de novo em alguns minutos." };
  }
}
