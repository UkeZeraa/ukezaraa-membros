/**
 * Como a decisão de um episódio é calculada.
 *
 * Cada lado tem a sua porcentagem:
 *  - site: soma dos votos com peso (apoiador e nível alto pesam mais);
 *  - Instagram: votos A/B dos comentários, contados pelo Hub.
 *
 * O resultado final mistura os dois pelo peso do site (site_weight_pct).
 * Ex.: peso 50 → metade da decisão vem do site, metade do Instagram,
 * não importa quantos votos cada lado teve. Se um lado ainda não tem voto
 * nenhum, o outro decide sozinho (o peso efetivo vira 100% ou 0%).
 */

export type TallyInput = {
  id: string;
  weighted: number;
  voters: number;
  instagram_votes: number;
};

export type TallyOption = TallyInput & {
  /** % dentro do site (0–100, inteiro) ou null se ninguém votou no site. */
  siteShare: number | null;
  /** % dentro do Instagram ou null se não há votos lá. */
  igShare: number | null;
  /** % final, já com o peso do site. */
  share: number;
};

export type Tally = {
  options: TallyOption[];
  /** Peso configurado do site (0–100). */
  siteWeight: number;
  /** Peso que o site está tendo de fato agora (0–100). */
  effectiveSiteWeight: number;
  totalVoters: number;
  totalWeighted: number;
  totalInstagram: number;
  /** Opção na frente, ou null se empate / sem votos. */
  leaderId: string | null;
};

/** Arredonda mantendo a soma em 100 (maior resto). */
function roundTo100(values: number[]): number[] {
  const floors = values.map((v) => Math.floor(v));
  let rest = 100 - floors.reduce((s, v) => s + v, 0);
  const order = values.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (rest <= 0) break;
    floors[i] += 1;
    rest -= 1;
  }
  return floors;
}

export function tally(rows: TallyInput[], siteWeightPct = 50): Tally {
  const siteWeight = Math.max(0, Math.min(100, Math.round(siteWeightPct)));
  const totalWeighted = rows.reduce((s, r) => s + Math.max(0, r.weighted), 0);
  const totalInstagram = rows.reduce((s, r) => s + Math.max(0, r.instagram_votes), 0);
  const totalVoters = rows.reduce((s, r) => s + Math.max(0, r.voters), 0);

  let w = siteWeight / 100;
  if (totalWeighted === 0 && totalInstagram > 0) w = 0;
  if (totalInstagram === 0 && totalWeighted > 0) w = 1;

  const raw = rows.map((r) => {
    const site = totalWeighted > 0 ? Math.max(0, r.weighted) / totalWeighted : null;
    const ig = totalInstagram > 0 ? Math.max(0, r.instagram_votes) / totalInstagram : null;
    if (site === null && ig === null) return 1 / Math.max(rows.length, 1);
    return w * (site ?? 0) + (1 - w) * (ig ?? 0);
  });

  const shares = rows.length > 0 ? roundTo100(raw.map((v) => v * 100)) : [];
  const siteShares = totalWeighted > 0 ? roundTo100(rows.map((r) => (Math.max(0, r.weighted) / totalWeighted) * 100)) : null;
  const igShares = totalInstagram > 0 ? roundTo100(rows.map((r) => (Math.max(0, r.instagram_votes) / totalInstagram) * 100)) : null;

  const options = rows.map((r, i) => ({
    ...r,
    siteShare: siteShares ? siteShares[i] : null,
    igShare: igShares ? igShares[i] : null,
    share: shares[i],
  }));

  let leaderId: string | null = null;
  if (totalWeighted + totalInstagram > 0) {
    const sorted = rows.map((r, i) => ({ id: r.id, v: raw[i] })).sort((a, b) => b.v - a.v);
    if (sorted.length === 1 || sorted[0].v - sorted[1].v > 1e-9) leaderId = sorted[0].id;
  }

  return {
    options,
    siteWeight,
    effectiveSiteWeight: Math.round(w * 100),
    totalVoters,
    totalWeighted,
    totalInstagram,
    leaderId,
  };
}
