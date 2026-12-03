import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { brl, dateOnly } from "@/lib/format";
import { ProfileForm } from "../forms";

export const metadata: Metadata = { title: "Perfil", robots: { index: false } };

const PAY_STATUS: Record<string, string> = {
  pending: "Aguardando",
  approved: "Pago",
  rejected: "Recusado",
  cancelled: "Cancelado",
  expired: "Expirou",
  refunded: "Estornado",
  error: "Com erro",
};

export default async function Page() {
  const viewer = await requireViewer("/membros/perfil");
  const supabase = await createClient();
  const { data: payments } = await supabase
    .from("mc_payments")
    .select("id, plan_id, pack_id, amount_cents, status, created_at, paid_at")
    .order("created_at", { ascending: false })
    .limit(20);

  return (
    <div className="grid gap-14 lg:grid-cols-2">
      <section aria-labelledby="perfil">
        <h1 id="perfil" className="text-5xl">Perfil</h1>
        <p className="mt-2 text-nevoa">@{viewer.profile.username} · {viewer.email}</p>
        <div className="mt-8">
          <ProfileForm displayName={viewer.profile.display_name ?? ""} instagram={viewer.profile.instagram ?? ""} />
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/recuperar" className="btn btn-ghost no-underline">Trocar senha</Link>
          <form action="/sair" method="post">
            <button type="submit" className="btn btn-ghost">Sair da conta</button>
          </form>
        </div>
      </section>
      <section aria-labelledby="pagamentos">
        <h2 id="pagamentos" className="text-2xl font-bold">Pagamentos</h2>
        {!payments || payments.length === 0 ? (
          <p className="mt-4 text-nevoa">Nenhum pagamento ainda.</p>
        ) : (
          <table className="mt-4 w-full text-left text-[0.95rem]">
            <thead className="text-nevoa">
              <tr>
                <th className="py-2 font-normal">Data</th>
                <th className="py-2 font-normal">Plano</th>
                <th className="py-2 font-normal">Valor</th>
                <th className="py-2 font-normal">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-veu">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-2">{dateOnly(p.created_at)}</td>
                  <td className="py-2 capitalize">{p.plan_id ?? `Cérebros · ${p.pack_id}`}</td>
                  <td className="py-2">{brl(p.amount_cents)}</td>
                  <td className="py-2">
                    {p.status === "pending" ? <Link href={`/apoiar/pix/${p.id}`}>{PAY_STATUS[p.status]}</Link> : PAY_STATUS[p.status] ?? p.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
