import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { brl } from "@/lib/format";
import { JOGO_URL, MOEDA } from "@/lib/zumbi";
import { PixWaiter } from "@/app/apoiar/pix/[id]/pix-waiter";
import { CardWaiter } from "./card-waiter";

export const metadata: Metadata = { title: `Pagar ${MOEDA.nome}`, robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VOLTAR = "/membros/jogos/zumbi/cerebros";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await requireViewer(`${VOLTAR}/pagar/${id}`);

  // RLS: só o dono enxerga o pagamento.
  const supabase = await createClient();
  const { data: pay } = await supabase
    .from("mc_payments")
    .select("id, status, amount_cents, qr_code, qr_code_base64, expires_at, method, pack_id, zz_credit_packs(cerebros, bonus)")
    .eq("id", id)
    .maybeSingle();
  if (!pay || !pay.pack_id) notFound();
  const pack = pay.zz_credit_packs as unknown as { cerebros: number; bonus: number } | null;
  const total = pack ? pack.cerebros + pack.bonus : 0;

  if (pay.status === "approved") {
    return (
      <div className="max-w-xl pt-10">
        <h1 className="text-5xl font-extrabold">{MOEDA.icone} +{total.toLocaleString("pt-BR")} {MOEDA.nome}!</h1>
        <p className="mt-4">Pagamento confirmado. Os {MOEDA.nome} já estão na sua conta — abra a aba Visual no jogo e escolha seu estilo.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href={JOGO_URL} className="btn btn-primary no-underline">▶ Abrir o jogo</a>
          <Link href={VOLTAR} className="btn btn-ghost no-underline">Ver carteira</Link>
        </div>
      </div>
    );
  }

  if (pay.status !== "pending") {
    return (
      <div className="max-w-xl pt-10">
        <h1 className="text-4xl font-extrabold">Essa cobrança não está mais válida.</h1>
        <p className="mt-4 text-nevoa">Ela expirou, foi recusada ou cancelada. Gere uma nova.</p>
        <Link href={VOLTAR} className="btn btn-primary mt-8 no-underline">Voltar aos pacotes</Link>
      </div>
    );
  }

  if (pay.method === "card") {
    return (
      <div className="max-w-xl pt-10">
        <h1 className="text-4xl font-extrabold">Confirmando o cartão…</h1>
        <p className="mt-3 text-nevoa">
          {brl(pay.amount_cents)} · {total.toLocaleString("pt-BR")} {MOEDA.nome}. Assim que o Mercado Pago aprovar, esta página atualiza sozinha.
        </p>
        <CardWaiter paymentId={pay.id} />
        <Link href={VOLTAR} className="btn btn-ghost mt-8 no-underline">Voltar aos pacotes</Link>
      </div>
    );
  }

  if (!pay.qr_code) notFound();
  return (
    <div className="grid gap-10 pt-8 md:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="max-w-xl">
        <h1 className="text-4xl font-extrabold md:text-5xl">Pague {brl(pay.amount_cents)} com Pix</h1>
        <p className="mt-3 text-nevoa">
          {total.toLocaleString("pt-BR")} {MOEDA.nome}. Abra o app do seu banco, escolha Pix e leia o QR code ou cole o código.
        </p>
        <PixWaiter paymentId={pay.id} code={pay.qr_code} expiresAt={pay.expires_at} />
      </div>
      {pay.qr_code_base64 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`data:image/png;base64,${pay.qr_code_base64}`} alt="QR code do Pix" width={320} height={320} className="w-full max-w-80 bg-white p-3" />
      )}
    </div>
  );
}
