import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { brl, dateTime, daysAgoIso } from "@/lib/format";

export default async function Page() {
  const db = createServiceClient();
  const since = daysAgoIso(30);
  const [{ data: stats }, { data: paid }, { count: pendingIdeas }, { data: payments }, { data: events }] = await Promise.all([
    db.rpc("mc_public_stats"),
    db.from("mc_payments").select("amount_cents").eq("status", "approved").gte("paid_at", since),
    db.from("mc_ideas").select("id", { count: "exact", head: true }).in("status", ["enviada", "em_analise"]),
    db.from("mc_payments").select("id, user_id, plan_id, pack_id, method, amount_cents, status, created_at").order("created_at", { ascending: false }).limit(15),
    db.from("mc_audit_log").select("id, action, target, ip, created_at").order("created_at", { ascending: false }).limit(25),
  ]);
  const s = (Array.isArray(stats) ? stats[0] : stats) as { members: number; supporters: number } | undefined;
  const userIds = [...new Set((payments ?? []).map((p) => p.user_id))];
  const { data: names } = userIds.length
    ? await db.from("mc_profiles").select("id, username").in("id", userIds)
    : { data: [] as { id: string; username: string }[] };
  const nameOf = new Map((names ?? []).map((n) => [n.id, n.username]));
  const revenue = (paid ?? []).reduce((sum, p) => sum + p.amount_cents, 0);

  const tiles = [
    { label: "membros", value: String(s?.members ?? 0) },
    { label: "apoiadores ativos", value: String(s?.supporters ?? 0) },
    { label: "recebido em 30 dias", value: brl(revenue) },
    { label: "ideias para ler", value: String(pendingIdeas ?? 0) },
  ];

  return (
    <div className="space-y-12">
      <p className="text-[0.95rem] text-nevoa">
        Algo não funcionando? Veja o <Link href="/configurar">diagnóstico da configuração</Link>.
      </p>
      <dl className="grid grid-cols-2 gap-6 md:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label}>
            <dt className="text-nevoa">{t.label}</dt>
            <dd className="font-display text-4xl font-extrabold">{t.value}</dd>
          </div>
        ))}
      </dl>

      <section>
        <h2 className="text-2xl font-bold">Últimos pagamentos</h2>
        <table className="mt-4 w-full text-left text-[0.95rem]">
          <thead className="text-nevoa">
            <tr><th className="py-2 font-normal">Quando</th><th className="font-normal">Membro</th><th className="font-normal">Plano</th><th className="font-normal">Valor</th><th className="font-normal">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-veu">
            {(payments ?? []).map((p) => (
              <tr key={p.id}>
                <td className="py-2">{dateTime(p.created_at)}</td>
                <td>@{nameOf.get(p.user_id) ?? "?"}</td>
                <td>{p.plan_id ?? `🧠 ${p.pack_id} (${p.method})`}</td>
                <td>{brl(p.amount_cents)}</td>
                <td>{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="text-2xl font-bold">Registro de segurança</h2>
        <p className="mt-1 text-nevoa">Cadastros, logins com falha, webhooks recusados e ações do painel.</p>
        <ul className="mt-4 divide-y divide-veu font-mono text-sm">
          {(events ?? []).map((e) => (
            <li key={e.id} className="flex flex-wrap gap-x-4 py-2">
              <span className="text-nevoa">{dateTime(e.created_at)}</span>
              <span>{e.action}</span>
              {e.ip && <span className="text-nevoa">{e.ip}</span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
