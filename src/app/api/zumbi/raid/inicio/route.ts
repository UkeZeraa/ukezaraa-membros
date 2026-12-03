import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/security";
import { jogadorLogado, json, lerCorpo } from "@/lib/zumbi";

const schema = z.object({
  zona: z.string().regex(/^[a-z]{2,20}$/),
  modo: z.string().regex(/^[a-z]{2,20}$/),
});

/** Começo de raid: o servidor anota a hora e devolve um bilhete de uso único. */
export async function POST(req: Request) {
  const eu = await jogadorLogado();
  if (!eu) return json({ erro: "entre na sua conta" }, 401);
  if (!(await rateLimit(`zumbi:raid:${eu.id}`, 40, 60 * 60))) return json({ erro: "muitas raids seguidas" }, 429);

  const parsed = schema.safeParse(await lerCorpo(req, 1_000));
  if (!parsed.success) return json({ erro: "dados inválidos" }, 400);

  const { data, error } = await createServiceClient()
    .from("zz_raids")
    .insert({ user_id: eu.id, zona: parsed.data.zona, modo: parsed.data.modo })
    .select("id")
    .single();
  if (error || !data) return json({ erro: "não foi possível começar" }, 500);
  return json({ token: data.id });
}
