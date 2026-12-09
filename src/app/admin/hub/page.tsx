import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { compact, dateTime } from "@/lib/format";
import { hubSecret } from "@/lib/hub";
import { pollTally } from "@/lib/polls";
import { siteUrl } from "@/lib/config";
import { updatePollWeight } from "../actions";
import { linkOrphansToStory, updateHubVideo } from "../hub-actions";
import { Field, Flash } from "../flash";

type Video = {
  id: string;
  hub_id: string;
  network: string;
  permalink: string;
  title: string | null;
  caption: string | null;
  published_at: string;
  story_id: string | null;
  part: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  metrics_at: string | null;
  hidden: boolean;
};
type PollRow = { id: string; video_id: string; status: string; question: string; site_weight_pct: number };
type SyncRow = { received: number; created: number; polls: number; errors: { id?: string; erro: string }[]; created_at: string };

export default async function Page({ searchParams }: { searchParams: Promise<{ msg?: string; rede?: string }> }) {
  const { msg, rede } = await searchParams;
  const network = rede === "tiktok" || rede === "youtube" ? rede : "instagram";
  const db = createServiceClient();
  const [{ data: videos }, { data: stories }, { data: syncs }, { count: orphans }] = await Promise.all([
    db
      .from("mc_hub_videos")
      .select("id, hub_id, network, permalink, title, caption, published_at, story_id, part, views, likes, comments, metrics_at, hidden")
      .eq("network", network)
      .order("published_at", { ascending: false })
      .limit(40),
    db.from("mc_stories").select("id, title").order("sort"),
    db.from("mc_hub_syncs").select("received, created, polls, errors, created_at").order("created_at", { ascending: false }).limit(5),
    db.from("mc_hub_videos").select("id", { count: "exact", head: true }).is("story_id", null),
  ]);
  const list = (videos as Video[] | null) ?? [];
  const { data: polls } = list.length
    ? await db.from("mc_polls").select("id, video_id, status, question, site_weight_pct").in("video_id", list.map((v) => v.id))
    : { data: [] };
  const pollByVideo = new Map(((polls as PollRow[] | null) ?? []).map((p) => [p.video_id, p]));
  const tallies = new Map(
    await Promise.all(((polls as PollRow[] | null) ?? []).map(async (p) => [p.id, await pollTally(db, p.id)] as const)),
  );
  const lastSync = ((syncs as SyncRow[] | null) ?? [])[0];
  const configured = hubSecret().length >= 32;

  return (
    <div className="space-y-14">
      <Flash msg={msg} />

      <section className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-2xl font-bold">Conexão com o UkeZaraa Hub</h2>
          <p className={configured ? "text-musgo" : "text-fome"}>
            {configured ? "Segredo configurado." : "Falta a variável HUB_SYNC_SECRET na Vercel (mínimo 32 caracteres)."}
          </p>
          <p className="text-sm text-nevoa">
            O Hub manda os vídeos para <code className="text-osso">{siteUrl()}/api/webhooks/hub</code> com o cabeçalho{" "}
            <code className="text-osso">Authorization: Bearer HUB_SYNC_SECRET</code>. O passo a passo para o Hub está em{" "}
            <code>HUB-INTEGRACAO.md</code>.
          </p>
          {lastSync ? (
            <div className="text-sm">
              <p>
                Última sincronização: <strong>{dateTime(lastSync.created_at)}</strong> · {lastSync.received} recebidos · {lastSync.created} novos ·{" "}
                {lastSync.polls} votações criadas
              </p>
              {lastSync.errors.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-fome">
                  {lastSync.errors.slice(0, 5).map((e, i) => (
                    <li key={i}>{e.id ? `${e.id}: ` : ""}{e.erro}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <p className="text-sm text-nevoa">O Hub ainda não mandou nenhum vídeo.</p>
          )}
        </div>

        {(orphans ?? 0) > 0 && (stories ?? []).length > 0 && (
          <form action={linkOrphansToStory} className="space-y-3 border border-veu p-5">
            <h2 className="text-xl font-bold">{orphans} vídeos sem história</h2>
            <p className="text-sm text-nevoa">
              Ligue todos de uma vez. A parte de cada um já vem do título (&quot;Parte 31&quot;); dá para corrigir na lista abaixo.
            </p>
            <Field label="História">
              <select name="story_id" className="field" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {(stories ?? []).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </Field>
            <button className="btn btn-primary" type="submit">Ligar todos</button>
          </form>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold">Episódios recebidos</h2>
          <nav className="flex gap-2" aria-label="Rede">
            {["instagram", "tiktok", "youtube"].map((r) => (
              <Link key={r} href={`/admin/hub?rede=${r}`} aria-current={network === r ? "page" : undefined} className="tag no-underline aria-[current=page]:bg-osso aria-[current=page]:text-breu">
                {r}
              </Link>
            ))}
          </nav>
        </div>
        {list.length === 0 && <p className="mt-4 text-nevoa">Nenhum vídeo dessa rede ainda.</p>}
        <ul className="mt-6 space-y-6">
          {list.map((v) => {
            const poll = pollByVideo.get(v.id);
            const t = poll ? tallies.get(poll.id) : null;
            return (
              <li key={v.id} className={`border border-veu p-5 ${v.hidden ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <p className="font-bold">
                    <a href={v.permalink} target="_blank" rel="noopener noreferrer">{v.title ?? v.caption?.split("\n")[0]?.slice(0, 90) ?? v.hub_id}</a>
                  </p>
                  <p className="font-mono text-xs text-nevoa">
                    {dateTime(v.published_at)}
                    {v.views != null && ` · ${compact(v.views)} views`}
                    {v.likes != null && ` · ${compact(v.likes)} curtidas`}
                    {v.comments != null && ` · ${compact(v.comments)} coment.`}
                    {v.metrics_at ? ` · métricas ${dateTime(v.metrics_at)}` : " · sem métricas"}
                  </p>
                </div>

                <form action={updateHubVideo} className="mt-3 flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={v.id} />
                  <label className="text-sm text-nevoa">
                    História
                    <select name="story_id" defaultValue={v.story_id ?? ""} className="field w-56 py-1.5">
                      <option value="">— nenhuma —</option>
                      {(stories ?? []).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                    </select>
                  </label>
                  <label className="text-sm text-nevoa">
                    Parte
                    <input name="part" type="number" min={0} max={9999} defaultValue={v.part ?? ""} className="field w-24 py-1.5" />
                  </label>
                  <label className="flex items-center gap-2 pb-2 text-sm text-nevoa">
                    <input type="checkbox" name="hidden" defaultChecked={v.hidden} /> Esconder do site
                  </label>
                  <button className="btn btn-ghost py-1.5 text-sm" type="submit">Salvar</button>
                  <Link href={`/episodios/${v.id}`} className="pb-2 text-sm">ver no site</Link>
                </form>

                {poll && t && (
                  <div className="mt-4 border-t border-veu pt-4 text-sm">
                    <p>
                      <strong>{poll.question}</strong> · {poll.status}
                    </p>
                    <ul className="mt-2 space-y-1 text-nevoa">
                      {t.options.map((o) => (
                        <li key={o.id}>
                          {o.hub_key}) {o.label}: site {o.voters} membros ({o.weighted} pts) · Instagram {o.instagram_votes} ·{" "}
                          <strong className="text-osso">final {o.share}%</strong>
                        </li>
                      ))}
                    </ul>
                    <form action={updatePollWeight} className="mt-3 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={poll.id} />
                      <input type="hidden" name="back" value="hub" />
                      <label className="text-nevoa">
                        Peso do site na decisão (%)
                        <input name="site_weight_pct" type="number" min={0} max={100} defaultValue={poll.site_weight_pct} className="field w-24 py-1.5" />
                      </label>
                      <button className="btn btn-ghost py-1.5 text-sm" type="submit">Salvar peso</button>
                      <Link href="/admin/votacoes" className="pb-2">abrir / encerrar em Votações</Link>
                    </form>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
