import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { siteUrl } from "@/lib/config";
import { closeOtherOpenPolls, closePoll, pollTally } from "@/lib/polls";

/**
 * Integração com o UkeZaraa Hub.
 * O contrato completo (o que o Hub manda e o que recebe de volta) está em HUB-INTEGRACAO.md.
 */

/** Votação de um vídeo fica aberta se ele for o mais novo com enquete e tiver até 72 h. */
const OPEN_WINDOW_MS = 72 * 60 * 60 * 1000;
const MAX_VIDEOS = 200;

export function hubSecret(): string {
  return (process.env.HUB_SYNC_SECRET ?? "").trim();
}

/** Confere "Authorization: Bearer <HUB_SYNC_SECRET>" em tempo constante. */
export function checkHubAuth(header: string | null): boolean {
  const secret = hubSecret();
  if (secret.length < 32 || !header) return false;
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const a = createHash("sha256").update(m[1].trim()).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------
// O que o Hub manda
// ---------------------------------------------------------------------
const cut = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => {
      const t = (v ?? "").trim();
      return t === "" ? null : t.slice(0, max);
    });
const httpsUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:";
    } catch {
      return false;
    }
  }, "precisa ser https");
/** Ausente (undefined) = não mexe; null = apaga; número = grava. */
const count = z.union([z.null(), z.coerce.number().int().min(0).max(1e13)]).optional();

const videoSchema = z.object({
  id: z.string().trim().min(1).max(80),
  rede: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.enum(["instagram", "tiktok", "youtube"])),
  link: httpsUrl,
  titulo: cut(200),
  legenda: cut(2200),
  capa: httpsUrl.nullish(),
  publicado_em: z.string().trim().refine((v) => !Number.isNaN(Date.parse(v)), "data inválida"),
  historia: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60)
    .nullish(),
  parte: z.coerce.number().int().min(0).max(9999).nullish(),
  metricas: z
    .object({
      visualizacoes: count,
      curtidas: count,
      comentarios: count,
      compartilhamentos: count,
      salvos: count,
      alcance: count,
      atualizado_em: z.string().nullish(),
    })
    .nullish(),
  enquete: z
    .object({
      pergunta: cut(160),
      opcoes: z
        .array(
          z.object({
            chave: z.string().trim().toUpperCase().regex(/^[A-Z]$/),
            texto: z.string().trim().min(1).transform((v) => v.slice(0, 80)),
            votos: count,
          }),
        )
        .length(2),
    })
    .nullish(),
});

export const syncSchema = z.object({ videos: z.array(z.unknown()).max(MAX_VIDEOS) });
export type HubVideoIn = z.infer<typeof videoSchema>;

/** "Parte 31", "parte 12 de ..." no título ou na legenda. */
export function parsePart(...texts: (string | null | undefined)[]): number | null {
  for (const t of texts) {
    const m = t?.match(/\bparte\s*(\d{1,4})\b/i);
    if (m) return Number(m[1]);
  }
  return null;
}

// ---------------------------------------------------------------------
// O que o site devolve
// ---------------------------------------------------------------------
export type DecisionOut = {
  votacao_id: string;
  status: string;
  pergunta: string;
  peso_site: number;
  peso_site_efetivo: number;
  membros: number;
  lider: string | null;
  vencedor: string | null;
  opcoes: {
    chave: string | null;
    texto: string;
    votos_site: number;
    pontos_site: number;
    votos_instagram: number;
    pct_site: number | null;
    pct_instagram: number | null;
    pct_final: number;
  }[];
};

export async function decisionFor(db: SupabaseClient, pollId: string, question: string): Promise<DecisionOut | null> {
  const t = await pollTally(db, pollId);
  if (!t) return null;
  const keyOf = (id: string | null) => t.options.find((o) => o.id === id)?.hub_key ?? null;
  return {
    votacao_id: pollId,
    status: t.poll.status,
    pergunta: question,
    peso_site: t.summary.siteWeight,
    peso_site_efetivo: t.summary.effectiveSiteWeight,
    membros: t.summary.totalVoters,
    lider: keyOf(t.summary.leaderId),
    vencedor: keyOf(t.poll.winner_option_id),
    opcoes: t.options.map((o) => ({
      chave: o.hub_key,
      texto: o.label,
      votos_site: o.voters,
      pontos_site: o.weighted,
      votos_instagram: o.instagram_votes,
      pct_site: o.siteShare,
      pct_instagram: o.igShare,
      pct_final: o.share,
    })),
  };
}

// ---------------------------------------------------------------------
// Sincronização
// ---------------------------------------------------------------------
type ExistingRow = { id: string; hub_id: string; network: string; story_id: string | null; part: number | null };

export type SyncResult = {
  ok: true;
  recebidos: number;
  novos: number;
  votacoes_criadas: number;
  erros: { indice: number; id?: string; erro: string }[];
  videos: { id: string; rede: string; site_id: string; pagina: string; votacao: DecisionOut | null }[];
};

export async function syncVideos(db: SupabaseClient, items: unknown[]): Promise<SyncResult> {
  const errors: SyncResult["erros"] = [];
  const valid: HubVideoIn[] = [];
  items.forEach((raw, i) => {
    const parsed = videoSchema.safeParse(raw);
    if (parsed.success) valid.push(parsed.data);
    else {
      const id = typeof (raw as { id?: unknown })?.id === "string" ? String((raw as { id: string }).id).slice(0, 80) : undefined;
      errors.push({ indice: i, id, erro: parsed.error.issues.map((x) => `${x.path.join(".") || "video"}: ${x.message}`).join("; ").slice(0, 300) });
    }
  });

  // Histórias que existem (para aceitar "historia" do Hub).
  const { data: storyRows } = await db.from("mc_stories").select("id, title");
  const stories = new Map(((storyRows ?? []) as { id: string; title: string }[]).map((s) => [s.id, s.title]));

  // O que já temos desses vídeos.
  const existing = new Map<string, ExistingRow>();
  const hubIds = [...new Set(valid.map((v) => v.id))];
  for (let i = 0; i < hubIds.length; i += 100) {
    const { data } = await db.from("mc_hub_videos").select("id, hub_id, network, story_id, part").in("hub_id", hubIds.slice(i, i + 100));
    ((data ?? []) as ExistingRow[]).forEach((r) => existing.set(`${r.network}:${r.hub_id}`, r));
  }

  let created = 0;
  let pollsCreated = 0;
  const out: SyncResult["videos"] = [];
  const now = new Date().toISOString();

  // Do mais antigo para o mais novo: a votação aberta fica sempre com o último episódio.
  valid.sort((a, b) => Date.parse(a.publicado_em) - Date.parse(b.publicado_em));

  // Último vídeo do Instagram com enquete (no lote ou já no banco).
  const { data: newestDb } = await db
    .from("mc_polls")
    .select("mc_hub_videos!mc_polls_video_id_fkey(published_at)")
    .eq("source", "hub")
    .order("created_at", { ascending: false })
    .limit(1);
  const newestDbAt = Date.parse(
    ((newestDb?.[0] as { mc_hub_videos?: { published_at?: string } | null } | undefined)?.mc_hub_videos?.published_at) ?? "1970-01-01",
  );
  const newestBatchWithPoll = [...valid].reverse().find((v) => v.rede === "instagram" && v.enquete);

  for (const v of valid) {
    const key = `${v.rede}:${v.id}`;
    const prev = existing.get(key);
    const m = v.metricas;
    const storyFromHub = v.historia && stories.has(v.historia) ? v.historia : null;
    const part = v.parte ?? prev?.part ?? parsePart(v.titulo, v.legenda);

    const row: Record<string, unknown> = {
      hub_id: v.id,
      network: v.rede,
      permalink: v.link,
      title: v.titulo,
      caption: v.legenda,
      published_at: new Date(v.publicado_em).toISOString(),
      part,
      updated_at: now,
    };
    if (v.capa) row.thumbnail_url = v.capa;
    if (storyFromHub) row.story_id = storyFromHub;
    if (m) {
      const metric: [string, number | null | undefined][] = [
        ["views", m.visualizacoes],
        ["likes", m.curtidas],
        ["comments", m.comentarios],
        ["shares", m.compartilhamentos],
        ["saves", m.salvos],
        ["reach", m.alcance],
      ];
      for (const [col, val] of metric) if (val !== undefined) row[col] = val;
      const at = m.atualizado_em && !Number.isNaN(Date.parse(m.atualizado_em)) ? new Date(m.atualizado_em).toISOString() : now;
      row.metrics_at = at;
    }

    let siteId: string;
    if (prev) {
      const { error } = await db.from("mc_hub_videos").update(row).eq("id", prev.id);
      if (error) {
        errors.push({ indice: -1, id: v.id, erro: "não consegui atualizar o vídeo" });
        continue;
      }
      siteId = prev.id;
    } else {
      const { data, error } = await db.from("mc_hub_videos").insert(row).select("id").single();
      if (error || !data) {
        errors.push({ indice: -1, id: v.id, erro: "não consegui salvar o vídeo" });
        continue;
      }
      siteId = data.id as string;
      created += 1;
      existing.set(key, { id: siteId, hub_id: v.id, network: v.rede, story_id: storyFromHub, part });
    }

    let decision: DecisionOut | null = null;
    if (v.rede === "instagram" && v.enquete) {
      const storyId = storyFromHub ?? prev?.story_id ?? null;
      const { data: pollRow } = await db.from("mc_polls").select("id, status, question").eq("video_id", siteId).maybeSingle();
      let pollId = (pollRow as { id: string } | null)?.id ?? null;
      let question = (pollRow as { question: string } | null)?.question ?? "";

      if (!pollId) {
        const publishedAt = Date.parse(v.publicado_em);
        const isNewest = newestBatchWithPoll === v && publishedAt >= newestDbAt;
        const open = isNewest && Date.now() - publishedAt <= OPEN_WINDOW_MS;
        question = v.enquete.pergunta && v.enquete.pergunta.length >= 3 ? v.enquete.pergunta : "O que acontece agora?";
        const { data: poll, error } = await db
          .from("mc_polls")
          .insert({
            series: (storyId ? stories.get(storyId) : null)?.slice(0, 60) ?? "UkeZaraa",
            episode_label: part != null ? `Parte ${part}` : "Episódio",
            question,
            status: "encerrada",
            video_id: siteId,
            source: "hub",
          })
          .select("id")
          .single();
        if (error || !poll) {
          errors.push({ indice: -1, id: v.id, erro: "não consegui criar a votação" });
        } else {
          pollId = poll.id as string;
          pollsCreated += 1;
          await db.from("mc_poll_options").insert(
            v.enquete.opcoes.map((o, i) => ({
              poll_id: pollId,
              label: o.texto,
              hub_key: o.chave,
              instagram_votes: o.votos ?? 0,
              sort: i,
            })),
          );
          if (open) {
            await closeOtherOpenPolls(db, pollId);
            await db.from("mc_polls").update({ status: "aberta", winner_option_id: null }).eq("id", pollId);
          } else {
            // Episódio antigo: entra no histórico já decidido.
            await closePoll(db, pollId);
          }
        }
      } else if ((pollRow as { status: string }).status !== "encerrada") {
        // Votação ainda valendo: atualiza os votos do Instagram.
        for (const o of v.enquete.opcoes) {
          if (o.votos == null) continue;
          await db.from("mc_poll_options").update({ instagram_votes: o.votos }).eq("poll_id", pollId).eq("hub_key", o.chave);
        }
      }
      if (pollId) decision = await decisionFor(db, pollId, question);
    }

    out.push({ id: v.id, rede: v.rede, site_id: siteId, pagina: `${siteUrl()}/episodios/${siteId}`, votacao: decision });
  }

  await db.from("mc_hub_syncs").insert({
    received: items.length,
    created,
    polls: pollsCreated,
    errors: errors.slice(0, 50),
  });

  return { ok: true, recebidos: items.length, novos: created, votacoes_criadas: pollsCreated, erros: errors, videos: out };
}

/** Decisões das últimas votações vindas do Hub (para o Hub mostrar o voto do site). */
export async function recentDecisions(db: SupabaseClient, limit = 20) {
  const { data } = await db
    .from("mc_polls")
    .select("id, question, mc_hub_videos!mc_polls_video_id_fkey(hub_id, network, permalink)")
    .not("video_id", "is", null)
    .neq("status", "rascunho")
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 50));
  const rows = (data ?? []) as unknown as {
    id: string;
    question: string;
    mc_hub_videos: { hub_id: string; network: string; permalink: string } | null;
  }[];
  const result = [];
  for (const r of rows) {
    const d = await decisionFor(db, r.id, r.question);
    if (d && r.mc_hub_videos) {
      result.push({ id: r.mc_hub_videos.hub_id, rede: r.mc_hub_videos.network, link: r.mc_hub_videos.permalink, votacao: d });
    }
  }
  return result;
}
