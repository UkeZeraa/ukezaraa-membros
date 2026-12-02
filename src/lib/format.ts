export function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function dateTime(value: string | Date): string {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function dateOnly(value: string | Date): string {
  return new Date(value).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

export function compact(n: number): string {
  return n.toLocaleString("pt-BR", { notation: n >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 });
}

export function percent(current: number, target: number): number {
  if (target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)));
}

export const TIER_NAMES: Record<number, string> = {
  0: "Leitor",
  1: "Aventureiro",
  2: "Guardião",
  3: "Lenda",
};

export const POST_KIND_LABEL: Record<string, string> = {
  novidade: "Novidade",
  historia: "Rumo da história",
  crescimento: "Crescimento do canal",
  bastidores: "Bastidores",
};

export const IDEA_KIND_LABEL: Record<string, string> = {
  ideia: "Ideia",
  roteiro: "Roteiro",
  personagem: "Personagem",
  historia: "História nova",
};

export const IDEA_STATUS_LABEL: Record<string, string> = {
  enviada: "Enviada",
  em_analise: "Em análise",
  aprovada: "Aprovada",
  usada: "Usada na história",
  recusada: "Não entrou",
};

export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

/** Níveis de influência (pontos dos últimos 30 dias). Mesmos números de mc_level_for no banco. */
export const LEVELS = [
  { level: 0, name: "Ouvinte", min: 0, bonus: 0 },
  { level: 1, name: "Conselheiro", min: 150, bonus: 0 },
  { level: 2, name: "Sábio", min: 500, bonus: 1 },
  { level: 3, name: "Oráculo", min: 1200, bonus: 2 },
] as const;

export const POINT_SOURCE_LABEL: Record<string, string> = {
  quiz: "Arena do Quiz",
  palavra: "Palavra do Oráculo",
  voto: "Votou no episódio",
  ideia_aprovada: "Ideia aprovada",
  ideia_usada: "Ideia usada na história",
  ajuste: "Ajuste da moderação",
};

export function timeOnly(value: string | Date): string {
  return new Date(value).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}
