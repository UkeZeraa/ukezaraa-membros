import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security";
import { jogadorLogado, json, lerCorpo } from "@/lib/zumbi";

const schema = z.object({ id: z.string().regex(/^[a-z0-9_]{2,40}$/) });

/** Compra de cosmético com Cérebros. Preço e saldo são conferidos dentro do banco. */
export async function POST(req: Request) {
  const eu = await jogadorLogado();
  if (!eu) return json({ erro: "Entre na sua conta para comprar." }, 401);
  if (!(await rateLimit(`zumbi:loja:${eu.id}`, 15, 60))) return json({ erro: "Calma! Tente de novo em instantes." }, 429);

  const parsed = schema.safeParse(await lerCorpo(req, 500));
  if (!parsed.success) return json({ erro: "Item inválido." }, 400);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("zz_buy_cosmetic", { p_item: parsed.data.id });
  if (error || !data) {
    const msg = error?.message ?? "";
    const erro = /insuficientes/.test(msg)
      ? "Cérebros insuficientes."
      : /já tem/.test(msg)
        ? "Você já tem esse item."
        : /não está à venda/.test(msg)
          ? "Esse item não está à venda."
          : "Não foi possível comprar agora.";
    return json({ erro }, 400);
  }
  const r = data as { cerebros: number; cosmeticos: string[] };
  return json({ ok: true, cerebros: r.cerebros, cosmeticos: r.cosmeticos });
}
