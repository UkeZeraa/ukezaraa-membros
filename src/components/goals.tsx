import type { Goal } from "@/lib/data/public";
import { compact, percent } from "@/lib/format";

const METRIC_LABEL: Record<string, string> = {
  seguidores_instagram: "seguidores no Instagram",
  curtidas_episodio: "curtidas no episódio",
  apoiadores: "apoiadores no Conselho",
  outra: "",
};

export function GoalList({ goals }: { goals: Goal[] }) {
  if (goals.length === 0) {
    return <p className="text-nevoa">Nenhuma meta aberta agora. A próxima aparece aqui assim que for lançada.</p>;
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {goals.map((g) => {
        const pct = percent(g.current_value, g.target_value);
        const done = g.status === "batida" || pct >= 100;
        return (
          <li key={g.id} className="frame flex flex-col gap-4 p-6" data-reveal="up">
            <div>
              <h3 className="text-2xl font-extrabold uppercase">{g.title}</h3>
              {g.description && <p className="mt-1 text-nevoa">{g.description}</p>}
            </div>
            <div className="mt-auto">
              <div className="flex items-baseline justify-between gap-4">
                <p>
                  <span className="font-display text-4xl font-extrabold" data-count={g.current_value}>{compact(g.current_value)}</span>
                  <span className="text-nevoa"> de {compact(g.target_value)} {METRIC_LABEL[g.metric]}</span>
                </p>
                <p className={`font-mono text-sm ${done ? "text-musgo" : "text-nevoa"}`}>{done ? "META BATIDA" : `${pct}%`}</p>
              </div>
              <div
                className="mt-3 h-2 overflow-hidden bg-veu"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label={g.title}
              >
                <div className={`h-full ${done ? "bg-musgo" : "bg-osso"}`} style={{ width: `${pct}%`, transition: "width 1.2s var(--ease-anime)" }} />
              </div>
              {g.reward && <p className="mt-3 border-l-2 border-ambar pl-3 text-[0.95rem]"><span className="font-mono text-xs uppercase text-ambar">Recompensa</span><br />{g.reward}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type GrowthRow = { recorded_on: string; instagram_followers: number | null; note: string | null };

/** Barras simples com os seguidores do Instagram ao longo do tempo. */
export function GrowthBars({ rows }: { rows: GrowthRow[] }) {
  const points = rows.filter((r) => r.instagram_followers !== null) as (GrowthRow & { instagram_followers: number })[];
  if (points.length === 0) return null;
  const max = Math.max(...points.map((p) => p.instagram_followers), 1);
  // A base do gráfico fica um pouco abaixo do menor valor para o crescimento aparecer.
  const floor = Math.floor(Math.min(...points.map((p) => p.instagram_followers)) * 0.85);
  const first = points[0].instagram_followers;
  const last = points[points.length - 1].instagram_followers;
  const diff = last - first;
  return (
    <div>
      <p className="text-nevoa">
        <span className="font-display text-5xl font-extrabold text-osso" data-count={last}>{compact(last)}</span> seguidores no Instagram
        {points.length > 1 && diff !== 0 && (
          <span className={diff > 0 ? "text-musgo" : "text-fome"}> · {diff > 0 ? "+" : ""}{compact(diff)} no período</span>
        )}
      </p>
      <div className="mt-4 flex h-32 items-end gap-1" data-reveal="panel" role="img" aria-label={`Seguidores no Instagram, de ${first} até ${last}`}>
        {points.map((p) => (
          <div
            key={p.recorded_on}
            title={`${new Date(p.recorded_on + "T12:00:00").toLocaleDateString("pt-BR")}: ${p.instagram_followers}${p.note ? ` · ${p.note}` : ""}`}
            className="flex-1 bg-osso/25 transition-colors hover:bg-osso"
            style={{ height: `${Math.max(6, ((p.instagram_followers - floor) / Math.max(1, max - floor)) * 100)}%` }}
          />
        ))}
      </div>
    </div>
  );
}
