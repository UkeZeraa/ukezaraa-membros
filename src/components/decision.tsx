import { compact } from "@/lib/format";

type Opt = { id: string; label: string; share: number; siteShare: number | null; igShare: number | null };

/**
 * Mostra de onde vem a decisão: a votação do site, a do Instagram e quanto cada uma pesa.
 * Usada no card do episódio (compacta) e na página do episódio / votação (completa).
 */
export function DecisionBreakdown({
  options,
  siteWeight,
  effectiveSiteWeight,
  totalVoters,
  totalInstagram,
  winnerId,
  compactView = false,
}: {
  options: Opt[];
  siteWeight: number;
  effectiveSiteWeight: number;
  totalVoters: number;
  totalInstagram: number;
  winnerId?: string | null;
  compactView?: boolean;
}) {
  const [a, b] = options;
  if (!a || !b) return null;
  const letters = ["A", "B"];

  const row = (label: string, sa: number | null, sb: number | null, note: string) => (
    <div>
      <div className="flex items-baseline justify-between gap-3 font-mono text-[0.7rem] uppercase tracking-[0.1em] text-nevoa">
        <span>{label}</span>
        <span>{note}</span>
      </div>
      {sa === null || sb === null ? (
        <div className="mt-1 h-2 bg-veu/40" aria-hidden="true" />
      ) : (
        <div className="tug mt-1 h-2" aria-hidden="true">
          <span style={{ width: `${sa}%`, background: "var(--color-osso)" }} />
          <span style={{ width: `${sb}%`, background: "var(--color-nevoa)", opacity: 0.4 }} />
        </div>
      )}
      <p className="sr-only">
        {label}: {sa === null ? "sem votos ainda" : `${a.label} ${sa}%, ${b.label} ${sb}%`}
      </p>
    </div>
  );

  if (compactView) {
    const lead = a.share === b.share ? null : a.share > b.share ? 0 : 1;
    const decided = winnerId ? options.findIndex((o) => o.id === winnerId) : -1;
    return (
      <div className="space-y-2">
        <p className="text-sm">
          {decided >= 0 ? (
            <>
              <span className="tag mr-2 text-musgo">decidido</span>
              <strong>{letters[decided]}) {options[decided].label}</strong> · {options[decided].share}%
            </>
          ) : lead !== null ? (
            <>
              <strong>{letters[lead]}) {options[lead].label}</strong> na frente · {options[lead].share}%
            </>
          ) : (
            <>Empate entre {a.label} e {b.label}</>
          )}
        </p>
        {row("Site", a.siteShare, b.siteShare, `${totalVoters} ${totalVoters === 1 ? "membro" : "membros"}`)}
        {row("Instagram", a.igShare, b.igShare, `${compact(totalInstagram)} votos`)}
        <p className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-ambar">O site vale {effectiveSiteWeight}% da decisão</p>
      </div>
    );
  }

  return (
    <div className="frame space-y-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="kicker">De onde vem a decisão</p>
        <p className="font-mono text-xs uppercase tracking-[0.1em] text-ambar">
          Site {effectiveSiteWeight}% · Instagram {100 - effectiveSiteWeight}%
        </p>
      </div>

      <div className="tug h-3" aria-hidden="true">
        <span style={{ width: `${effectiveSiteWeight}%`, background: "var(--color-ambar)" }} />
        <span style={{ width: `${100 - effectiveSiteWeight}%`, background: "var(--color-nevoa)", opacity: 0.35 }} />
      </div>

      <table className="w-full text-left text-sm">
        <thead className="font-mono text-[0.7rem] uppercase tracking-[0.1em] text-nevoa">
          <tr>
            <th className="py-1 font-normal">Caminho</th>
            <th className="py-1 text-right font-normal">Site</th>
            <th className="py-1 text-right font-normal">Instagram</th>
            <th className="py-1 text-right font-normal">Final</th>
          </tr>
        </thead>
        <tbody>
          {options.map((o, i) => (
            <tr key={o.id} className="border-t border-veu">
              <td className="py-2 pr-2">
                <span className="font-mono text-xs text-nevoa">{letters[i]}) </span>
                {o.label}
                {winnerId === o.id && <span className="tag ml-2 text-musgo">escolhido</span>}
              </td>
              <td className="py-2 text-right tabular-nums">{o.siteShare === null ? "–" : `${o.siteShare}%`}</td>
              <td className="py-2 text-right tabular-nums">{o.igShare === null ? "–" : `${o.igShare}%`}</td>
              <td className="py-2 text-right font-bold tabular-nums">{o.share}%</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="text-sm text-nevoa">
        {totalVoters} {totalVoters === 1 ? "membro votou" : "membros votaram"} no site e {compact(totalInstagram)}{" "}
        {totalInstagram === 1 ? "pessoa votou" : "pessoas votaram"} nos comentários do Instagram.{" "}
        {effectiveSiteWeight === siteWeight
          ? `A votação do site vale ${siteWeight}% do resultado, não importa quantos votos cada lado teve.`
          : effectiveSiteWeight === 100
            ? "Ainda não chegaram votos do Instagram, então por enquanto o site decide sozinho."
            : effectiveSiteWeight === 0
              ? `Ninguém votou no site ainda: quando votarem, o site passa a valer ${siteWeight}% do resultado.`
              : `O site vale ${siteWeight}% do resultado.`}{" "}
        Apoiadores e jogadores de nível alto têm voto com mais peso aqui dentro.
      </p>
    </div>
  );
}

/** Números do vídeo (Hub). Mostra só o que existe. */
export function MetricsRow({
  views,
  likes,
  comments,
  shares,
  saves,
  className = "",
}: {
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares?: number | null;
  saves?: number | null;
  className?: string;
}) {
  const items = [
    ["visualizações", views],
    ["curtidas", likes],
    ["comentários", comments],
    ["envios", shares ?? null],
    ["salvos", saves ?? null],
  ].filter(([, v]) => v !== null && v !== undefined) as [string, number][];
  if (items.length === 0) return null;
  return (
    <dl className={`flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs uppercase tracking-[0.08em] text-nevoa ${className}`}>
      {items.map(([label, v]) => (
        <div key={label} className="flex items-baseline gap-1.5">
          <dt>{label}</dt>
          <dd className="order-first font-bold text-osso tabular-nums">{compact(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
