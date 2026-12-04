import { getViewer } from "@/lib/auth";
import { criarCobrancaPacote, pedidoSchema } from "@/lib/cerebros";
import { createClient } from "@/lib/supabase/server";
import { brl } from "@/lib/format";
import { json, lerCorpo } from "@/lib/zumbi";

/**
 * Recarga de Cérebros sem sair do jogo.
 * GET: pacotes à venda. POST { pack, method }: gera o Pix (QR + copia e cola)
 * ou o link do cartão; o jogo acompanha o pagamento em /api/pix/[id].
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.from("zz_credit_packs").select("id, name, cerebros, bonus, price_cents").order("sort");
  const pacotes = (data ?? []).map((p) => ({ id: p.id, nome: p.name, cerebros: p.cerebros, bonus: p.bonus, preco: brl(p.price_cents) }));
  return json({ pacotes });
}

export async function POST(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return json({ erro: "Entre na sua conta para recarregar." }, 401);
  const pedido = pedidoSchema.safeParse(await lerCorpo(req, 300));
  if (!pedido.success) return json({ erro: "Escolha um pacote." }, 400);

  const c = await criarCobrancaPacote(viewer, pedido.data);
  if (!c.ok) return json({ erro: c.error }, 400);
  return json({
    id: c.paymentId,
    metodo: c.method,
    total: c.total,
    valor: brl(c.amountCents),
    pix: c.qrCode,
    qr: c.qrCodeBase64,
    cartao: c.checkoutUrl,
  });
}
