"use server";

import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { criarCobrancaPacote, PAGINA_CEREBROS, pedidoSchema } from "@/lib/cerebros";
import type { ActionState } from "@/components/form-bits";

/** Compra de um pacote de Cérebros com Pix ou cartão (Mercado Pago). */
export async function buyPackAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const viewer = await requireViewer(PAGINA_CEREBROS);
  const pedido = pedidoSchema.safeParse({ pack: formData.get("pack"), method: formData.get("method") });
  if (!pedido.success) return { error: "Escolha um pacote." };

  const c = await criarCobrancaPacote(viewer, pedido.data);
  if (!c.ok) return { error: c.error };

  // Cartão: a pessoa paga na página do próprio Mercado Pago e volta para cá.
  redirect(c.checkoutUrl ?? `${PAGINA_CEREBROS}/pagar/${c.paymentId}`);
}
