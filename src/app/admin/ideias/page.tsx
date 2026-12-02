import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { dateTime, IDEA_KIND_LABEL, IDEA_STATUS_LABEL } from "@/lib/format";
import { updateIdea } from "../actions";
import { Flash } from "../flash";

const FILTERS = ["abertas", "aprovada", "usada", "recusada"] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; f?: string }> }) {
  const { msg, f } = await searchParams;
  const filter = FILTERS.includes(f as (typeof FILTERS)[number]) ? f! : "abertas";
  const db = createServiceClient();
  let q = db.from("mc_ideas").select("*").order("created_at", { ascending: true }).limit(50);
  q = filter === "abertas" ? q.in("status", ["enviada", "em_analise"]) : q.eq("status", filter);
  const { data: ideas } = await q;

  const ids = [...new Set((ideas ?? []).map((i) => i.user_id as string))];
  const { data: authors } = ids.length
    ? await db.from("mc_profiles").select("id, username, instagram").in("id", ids)
    : { data: [] as { id: string; username: string; instagram: string | null }[] };
  const authorOf = new Map((authors ?? []).map((a) => [a.id, a]));

  return (
    <div>
      <Flash msg={msg} />
      <div className="mb-8 flex flex-wrap gap-2">
        {FILTERS.map((x) => (
          <Link key={x} href={`/admin/ideias?f=${x}`} className={`btn py-1.5 no-underline ${x === filter ? "btn-primary" : "btn-ghost"}`}>
            {x === "abertas" ? "Para ler" : IDEA_STATUS_LABEL[x]}
          </Link>
        ))}
      </div>
      {(ideas ?? []).length === 0 && <p className="text-nevoa">Nada por aqui.</p>}
      <ul className="space-y-10">
        {(ideas ?? []).map((i) => {
          const author = authorOf.get(i.user_id);
          const credit = i.credited_as ?? author?.instagram ?? author?.username ?? "";
          return (
            <li key={i.id} className="grid gap-6 border-t border-veu pt-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div>
                <p className="text-sm text-nevoa">
                  {IDEA_KIND_LABEL[i.kind]} · @{author?.username}
                  {author?.instagram && ` (IG @${author.instagram})`} · {dateTime(i.created_at)}
                </p>
                <h3 className="mt-1 text-xl font-bold">{i.title}</h3>
                <p className="mt-2 whitespace-pre-line">{i.body}</p>
              </div>
              <form action={updateIdea} className="space-y-3">
                <input type="hidden" name="id" value={i.id} />
                <select name="status" defaultValue={i.status} className="field">
                  {Object.entries(IDEA_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <input name="credited_as" defaultValue={credit} className="field" placeholder="@ do criador nos créditos" maxLength={31} />
                <input name="used_in" defaultValue={i.used_in ?? ""} className="field" placeholder="Usada em (ex.: Fome Herdada Parte 21)" maxLength={120} />
                <textarea name="admin_note" defaultValue={i.admin_note ?? ""} className="field" rows={2} placeholder="Recado para quem enviou (opcional)" maxLength={500} />
                <button className="btn btn-primary" type="submit">Salvar</button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
