import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { brl, dateOnly } from "@/lib/format";
import { PixWaiter } from "./pix-waiter";

export const metadata: Metadata = { title: "Pagar com Pix", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const viewer = await requireViewer(`/apoiar/pix/${id}`);

  const supabase = await createClient();
  const { data: pay } = await supabase
    .from("mc_payments")
    .select("id, status, amount_cents, qr_code, qr_code_base64, expires_at, plan_id, mc_plans(name)")
    .eq("id", id)
    .maybeSingle();
  if (!pay) notFound();

  const planName = (pay.mc_plans as unknown as { name: string } | null)?.name ?? pay.plan_id;

  if (pay.status === "approved") {
    return (
      <div className="max-w-xl pt-10">
        <h1 className="text-5xl font-extrabold">Apoio confirmado.</h1>
        <p className="mt-4">
          Seu plano {planName} está ativo
          {viewer.membership && <> até {dateOnly(viewer.membership.expires_at)}</>}. Obrigado por fazer a história andar.
        </p>
        <Link href="/membros" className="btn btn-primary mt-8 no-underline">Ir para minha área</Link>
      </div>
    );
  }

  if (pay.status !== "pending" || !pay.qr_code) {
    return (
      <div className="max-w-xl pt-10">
        <h1 className="text-4xl font-extrabold">Esse Pix não está mais válido.</h1>
        <p className="mt-4 text-nevoa">Ele expirou ou foi cancelado. Gere um novo na página de planos.</p>
        <Link href="/apoiar" className="btn btn-primary mt-8 no-underline">Voltar aos planos</Link>
      </div>
    );
  }

  return (
    <div className="grid gap-10 pt-8 md:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="max-w-xl">
        <h1 className="text-4xl font-extrabold md:text-5xl">Pague {brl(pay.amount_cents)} com Pix</h1>
        <p className="mt-3 text-nevoa">Plano {planName}. Abra o app do seu banco, escolha Pix e leia o QR code ou cole o código.</p>
        <PixWaiter paymentId={pay.id} code={pay.qr_code} expiresAt={pay.expires_at} />
      </div>
      {pay.qr_code_base64 && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`data:image/png;base64,${pay.qr_code_base64}`}
          alt="QR code do Pix"
          width={320}
          height={320}
          className="w-full max-w-80 bg-white p-3"
        />
      )}
    </div>
  );
}
