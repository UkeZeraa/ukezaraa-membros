import { createServiceClient } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { pollTally } from "@/lib/polls";
import { createGoal, createPoll, deletePoll, setPollStatus, updateGoal, updateInstagramVotes, updatePollWeight } from "../actions";
import { Field, Flash } from "../flash";

type Option = { id: string; label: string; instagram_votes: number; sort: number };
type Poll = { id: string; series: string; episode_label: string; question: string; status: string; closes_at: string | null; winner_option_id: string | null; created_at: string; site_weight_pct: number; source: string; mc_poll_options: Option[] };

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const db = createServiceClient();
  const [{ data: polls }, { data: goals }] = await Promise.all([
    db.from("mc_polls").select("*, mc_poll_options(id, label, instagram_votes, sort)").order("created_at", { ascending: false }).limit(15),
    db.from("mc_goals").select("*").order("status").order("sort"),
  ]);

  const results = new Map<string, { voters: number; weighted: number; share: number }>();
  await Promise.all(
    ((polls as Poll[] | null) ?? []).map(async (p) => {
      const t = await pollTally(db, p.id);
      t?.options.forEach((o) => results.set(o.id, { voters: o.voters, weighted: o.weighted, share: o.share }));
    }),
  );

  return (
    <div className="space-y-16">
      <Flash msg={msg} />

      <section className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form action={createPoll} className="space-y-4">
          <h2 className="text-2xl font-bold">Nova votação</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Série"><input name="series" className="field" required maxLength={60} placeholder="Fome Herdada" /></Field>
            <Field label="Episódio"><input name="episode_label" className="field" required maxLength={40} placeholder="Parte 20" /></Field>
          </div>
          <Field label="Pergunta"><input name="question" className="field" required maxLength={160} placeholder="O que a aranha faz agora?" /></Field>
          <fieldset className="space-y-3 border border-fome/40 p-4">
            <legend className="px-1 text-fome">Caminho A</legend>
            <input name="a_label" className="field" required maxLength={80} placeholder="Título curto" />
            <textarea name="a_description" className="field" rows={2} maxLength={300} placeholder="Descrição (opcional)" />
          </fieldset>
          <fieldset className="space-y-3 border border-musgo/40 p-4">
            <legend className="px-1 text-musgo">Caminho B</legend>
            <input name="b_label" className="field" required maxLength={80} placeholder="Título curto" />
            <textarea name="b_description" className="field" rows={2} maxLength={300} placeholder="Descrição (opcional)" />
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Fecha em (opcional)"><input name="closes_at" type="datetime-local" className="field" /></Field>
            <Field label="Status">
              <select name="status" className="field" defaultValue="aberta">
                <option value="aberta">Abrir agora</option>
                <option value="rascunho">Rascunho</option>
              </select>
            </Field>
          </div>
          <p className="text-sm text-nevoa">Abrir uma votação nova encerra a que estiver aberta. Votações dos vídeos do Instagram são criadas sozinhas pelo Hub; esta aqui é para votações avulsas.</p>
          <button className="btn btn-primary" type="submit">Criar votação</button>
        </form>

        <div>
          <h2 className="text-2xl font-bold">Votações</h2>
          <ul className="mt-4 space-y-8">
            {((polls as Poll[] | null) ?? []).map((p) => (
              <li key={p.id} className="border border-veu p-5">
                <p className="text-sm text-nevoa">
                  {p.series} · {p.episode_label} · <strong className="text-osso">{p.status}</strong>
                  {p.closes_at && ` · fecha ${dateTime(p.closes_at)}`}
                  {p.source === "hub" && " · veio do Hub"}
                </p>
                <p className="mt-1 text-lg font-bold">{p.question}</p>
                <ul className="mt-3 space-y-3">
                  {[...p.mc_poll_options].sort((a, b) => a.sort - b.sort).map((o) => {
                    const r = results.get(o.id) ?? { voters: 0, weighted: 0, share: 0 };
                    return (
                      <li key={o.id} className="flex flex-wrap items-end justify-between gap-3">
                        <span>
                          {o.label} {p.winner_option_id === o.id && <strong className="text-musgo">· venceu</strong>}
                          <span className="block text-sm text-nevoa">{r.voters} membros · {r.weighted} pontos no site · {o.instagram_votes} no Instagram · <strong className="text-osso">final {r.share}%</strong></span>
                        </span>
                        <form action={updateInstagramVotes} className="flex items-end gap-2">
                          <input type="hidden" name="option_id" value={o.id} />
                          <label className="text-sm text-nevoa">
                            Votos no IG
                            <input name="instagram_votes" type="number" min={0} defaultValue={o.instagram_votes} className="field w-28 py-1.5" />
                          </label>
                          <button className="btn btn-ghost py-1.5 text-sm" type="submit">Salvar</button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
                <form action={updatePollWeight} className="mt-4 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <label className="text-sm text-nevoa">
                    Peso do site na decisão (%)
                    <input name="site_weight_pct" type="number" min={0} max={100} defaultValue={p.site_weight_pct} className="field w-24 py-1.5" />
                  </label>
                  <button className="btn btn-ghost py-1.5 text-sm" type="submit">Salvar peso</button>
                </form>
                <div className="mt-4 flex flex-wrap gap-2">
                  {p.status !== "encerrada" && (
                    <form action={setPollStatus}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="status" value="encerrada" />
                      <button className="btn btn-primary py-1.5 text-sm" type="submit">Encerrar e definir vencedor</button>
                    </form>
                  )}
                  {p.status !== "aberta" && (
                    <form action={setPollStatus}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="status" value="aberta" />
                      <button className="btn btn-ghost py-1.5 text-sm" type="submit">Abrir</button>
                    </form>
                  )}
                  <form action={deletePoll}>
                    <input type="hidden" name="id" value={p.id} />
                    <button className="btn btn-ghost py-1.5 text-sm" type="submit">Apagar</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form action={createGoal} className="space-y-4">
          <h2 className="text-2xl font-bold">Nova meta</h2>
          <Field label="Título"><input name="title" className="field" required maxLength={100} placeholder="1.000 seguidores no Instagram" /></Field>
          <Field label="Descrição"><textarea name="description" className="field" rows={2} maxLength={500} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Mede">
              <select name="metric" className="field">
                <option value="seguidores_instagram">Seguidores IG</option>
                <option value="curtidas_episodio">Curtidas no episódio</option>
                <option value="apoiadores">Apoiadores (automático)</option>
                <option value="outra">Outra</option>
              </select>
            </Field>
            <Field label="Valor atual"><input name="current_value" type="number" min={0} defaultValue={0} className="field" /></Field>
            <Field label="Meta"><input name="target_value" type="number" min={1} required className="field" /></Field>
          </div>
          <Field label="Recompensa quando bater"><input name="reward" className="field" maxLength={200} placeholder="Episódio extra da Fome Herdada" /></Field>
          <input type="hidden" name="sort" value="0" />
          <button className="btn btn-primary" type="submit">Criar meta</button>
        </form>

        <div>
          <h2 className="text-2xl font-bold">Metas</h2>
          <ul className="mt-4 divide-y divide-veu">
            {(goals ?? []).map((g) => (
              <li key={g.id} className="py-4">
                <p className="font-bold">{g.title}</p>
                <form action={updateGoal} className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={g.id} />
                  <label className="text-sm text-nevoa">
                    Atual {g.metric === "apoiadores" && "(automático)"}
                    <input name="current_value" type="number" min={0} defaultValue={g.current_value} className="field w-32 py-1.5" />
                  </label>
                  <span className="pb-2 text-nevoa">de {g.target_value}</span>
                  <select name="status" defaultValue={g.status} className="field w-36 py-1.5">
                    <option value="ativa">Ativa</option>
                    <option value="batida">Batida</option>
                    <option value="arquivada">Arquivada</option>
                  </select>
                  <button className="btn btn-ghost py-1.5 text-sm" type="submit">Salvar</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
