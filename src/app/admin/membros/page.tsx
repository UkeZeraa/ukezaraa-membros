import { createServiceClient } from "@/lib/supabase/server";
import { dateOnly, TIER_NAMES } from "@/lib/format";
import { grantPlan, setBan } from "../actions";
import { Flash } from "../flash";

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; q?: string }> }) {
  const { msg, q } = await searchParams;
  const term = (q ?? "").toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 30);
  const db = createServiceClient();

  let query = db.from("mc_profiles").select("id, username, instagram, role, banned, ban_reason, created_at").order("created_at", { ascending: false }).limit(50);
  if (term) query = query.or(`username.ilike.%${term}%,instagram.ilike.%${term}%`);
  const [{ data: members }, { data: plans }] = await Promise.all([query, db.from("mc_plans").select("id, name").order("sort")]);

  const ids = (members ?? []).map((m) => m.id);
  const { data: memberships } = ids.length
    ? await db.from("mc_memberships").select("user_id, tier, expires_at").in("user_id", ids)
    : { data: [] as { user_id: string; tier: number; expires_at: string }[] };
  const planOf = new Map((memberships ?? []).map((m) => [m.user_id, m]));

  return (
    <div>
      <Flash msg={msg} />
      <form className="mb-8 flex max-w-md gap-2" action="/admin/membros">
        <input name="q" defaultValue={term} className="field" placeholder="Buscar por usuário ou @ do Instagram" />
        <button className="btn btn-ghost" type="submit">Buscar</button>
      </form>
      <ul className="divide-y divide-veu border-y border-veu">
        {(members ?? []).map((m) => {
          const ms = planOf.get(m.id);
          const active = ms && new Date(ms.expires_at) > new Date();
          return (
            <li key={m.id} className="grid gap-4 py-5 lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-center">
              <div>
                <p className="font-bold">
                  @{m.username} {m.role === "admin" && <span className="text-ambar">· admin</span>}
                  {m.banned && <span className="text-fome"> · bloqueado</span>}
                </p>
                <p className="text-sm text-nevoa">
                  {m.instagram ? `IG @${m.instagram} · ` : ""}desde {dateOnly(m.created_at)}
                  {active ? ` · ${TIER_NAMES[ms!.tier]} até ${dateOnly(ms!.expires_at)}` : ""}
                  {m.banned && m.ban_reason ? ` · motivo: ${m.ban_reason}` : ""}
                </p>
              </div>
              <form action={grantPlan} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={m.id} />
                <select name="plan" className="field w-36 py-1.5">
                  {(plans ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <input name="days" type="number" min={1} max={366} defaultValue={30} className="field w-20 py-1.5" aria-label="Dias" />
                <button className="btn btn-ghost py-1.5 text-sm" type="submit">Dar plano</button>
              </form>
              {m.role !== "admin" && (
                <form action={setBan} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={m.id} />
                  <input type="hidden" name="banned" value={m.banned ? "false" : "true"} />
                  {!m.banned && <input name="reason" className="field w-40 py-1.5" placeholder="Motivo" maxLength={200} />}
                  <button className="btn btn-ghost py-1.5 text-sm" type="submit">{m.banned ? "Desbloquear" : "Bloquear"}</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
