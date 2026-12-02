import { createServiceClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { addBlockedWord, dismissReports, hideMessage, muteUser, removeBlockedWord } from "../community-actions";
import { Flash } from "../flash";

type Report = { message_id: number; reason: string; created_at: string };
type Msg = { id: number; room_id: string; user_id: string; username: string; body: string; hidden: boolean; created_at: string };

const REASON: Record<string, string> = { ofensa: "ofensa", spam: "spam", golpe: "golpe", spoiler: "spoiler", outro: "outro" };

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = createServiceClient();

  const [{ data: reports }, { data: removed }, { data: muted }, { data: words }] = await Promise.all([
    db.from("mc_chat_reports").select("message_id, reason, created_at").order("created_at", { ascending: false }).limit(300),
    db.from("mc_chat_removed").select("message_id, body, reason, removed_at").order("removed_at", { ascending: false }).limit(20),
    db.from("mc_profiles").select("id, username, muted_until").gt("muted_until", new Date().toISOString()).order("muted_until"),
    db.from("mc_blocked_words").select("word").order("word"),
  ]);

  // Agrupa denúncias por mensagem.
  const grouped = new Map<number, { count: number; reasons: Set<string>; last: string }>();
  for (const r of (reports as Report[] | null) ?? []) {
    const g = grouped.get(r.message_id) ?? { count: 0, reasons: new Set<string>(), last: r.created_at };
    g.count += 1;
    g.reasons.add(REASON[r.reason] ?? r.reason);
    grouped.set(r.message_id, g);
  }
  const ids = [...grouped.keys()];
  const { data: msgs } = ids.length
    ? await db.from("mc_chat_messages").select("id, room_id, user_id, username, body, hidden, created_at").in("id", ids)
    : { data: [] as Msg[] };
  const open = ((msgs as Msg[] | null) ?? [])
    .filter((m) => !m.hidden)
    .map((m) => ({ ...m, ...grouped.get(m.id)! }))
    .sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-14">
      <Flash msg={msg} />

      <section aria-labelledby="denuncias">
        <h2 id="denuncias" className="text-2xl font-bold">Denúncias abertas</h2>
        <p className="mt-1 text-nevoa">Com 3 denúncias de contas com mais de 24h a mensagem some sozinha. As que estão aqui ainda estão visíveis.</p>
        {open.length === 0 ? (
          <p className="mt-4 text-nevoa">Nenhuma denúncia aberta.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {open.map((m) => (
              <li key={m.id} className="border border-veu p-4">
                <p className="text-sm text-nevoa">
                  #{m.room_id} · @{m.username} · {dateTime(m.created_at)} · {m.count} denúncia(s): {[...m.reasons].join(", ")}
                </p>
                <p className="mt-1 break-words">{m.body}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <form action={hideMessage}>
                    <input type="hidden" name="id" value={m.id} />
                    <button className="btn btn-primary py-1.5">Remover</button>
                  </form>
                  <form action={muteUser}>
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <input type="hidden" name="minutes" value={1440} />
                    <button className="btn btn-ghost py-1.5">Silenciar 1 dia</button>
                  </form>
                  <form action={muteUser}>
                    <input type="hidden" name="user_id" value={m.user_id} />
                    <input type="hidden" name="minutes" value={10080} />
                    <button className="btn btn-ghost py-1.5">Silenciar 7 dias</button>
                  </form>
                  <form action={dismissReports}>
                    <input type="hidden" name="id" value={m.id} />
                    <button className="btn btn-ghost py-1.5">Está tudo certo</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm text-nevoa">Para bloquear a conta de vez, use a aba Membros.</p>
      </section>

      <div className="grid gap-12 lg:grid-cols-2">
        <section aria-labelledby="silenciados">
          <h2 id="silenciados" className="text-2xl font-bold">Silenciados agora</h2>
          {(muted ?? []).length === 0 ? (
            <p className="mt-3 text-nevoa">Ninguém.</p>
          ) : (
            <ul className="mt-3 divide-y divide-veu border-y border-veu">
              {(muted ?? []).map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-3 py-2">
                  <span>@{u.username} · até {dateTime(u.muted_until as string)}</span>
                  <form action={muteUser}>
                    <input type="hidden" name="user_id" value={u.id} />
                    <input type="hidden" name="minutes" value={0} />
                    <button className="btn btn-ghost py-1">Liberar</button>
                  </form>
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-12 text-2xl font-bold">Removidas recentemente</h2>
          {(removed ?? []).length === 0 ? (
            <p className="mt-3 text-nevoa">Nenhuma.</p>
          ) : (
            <ul className="mt-3 space-y-3 text-[0.95rem]">
              {(removed ?? []).map((r) => (
                <li key={r.message_id}>
                  <span className="text-nevoa">{dateTime(r.removed_at)} · {r.reason}:</span> <span className="break-words">{r.body}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="palavras">
          <h2 id="palavras" className="text-2xl font-bold">Palavras bloqueadas</h2>
          <p className="mt-1 text-nevoa">
            O filtro ignora acento, maiúscula e número no lugar de letra (p0rr4). Vale a palavra inteira e o plural. Links já são
            bloqueados sempre.
          </p>
          <form action={addBlockedWord} className="mt-4 flex gap-2">
            <label htmlFor="word" className="sr-only">Palavra</label>
            <input id="word" name="word" className="field" placeholder="palavra ou expressão curta" maxLength={92} required />
            <button className="btn btn-primary">Bloquear</button>
          </form>
          <ul className="mt-4 flex flex-wrap gap-2">
            {(words ?? []).map((w) => (
              <li key={w.word}>
                <form action={removeBlockedWord} className="flex items-center gap-1 rounded-full bg-veu py-1 pl-3 pr-1 text-sm">
                  <span>{w.word}</span>
                  <input type="hidden" name="word" value={w.word} />
                  <button aria-label={`Liberar ${w.word}`} className="rounded-full px-2 text-nevoa hover:bg-noite hover:text-osso">×</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
