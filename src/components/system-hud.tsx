"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { browserClient, friendlyError, type PublicSupabase } from "@/lib/supabase/browser";
import { LEVELS } from "@/lib/format";

export type Mission = { id: string; title: string; description: string; reward: number; href: string; done: boolean; claimed: boolean };
export type MissionState = {
  day: string;
  missions: Mission[];
  streak: number;
  points: number;
  level: number;
  eligible: boolean;
  awarded?: number;
  bonus?: number;
};

type Toast = { id: number; title: string; text: string; tone?: "info" | "ok" | "warn" };

/** Dicas do Sistema para cada página (aparecem na primeira visita). */
const TIPS: [string, string][] = [
  ["/ler/", "Role para ler. Os quadros ganham vida quando aparecem. No fim do capítulo, reaja e ganhe a missão de leitura."],
  ["/historias", "Aqui ficam todas as histórias. Capítulos com cadeado chegam antes para apoiadores."],
  ["/membros/jogos/palavra", "Uma palavra de 5 letras por dia, igual para todos. Quanto menos tentativas, mais influência."],
  ["/membros/jogos/quiz", "Pergunta ao vivo para todo mundo. Responda rápido: a velocidade vale pontos."],
  ["/membros/jogos", "Arena do Quiz é ao vivo com a galera. A Palavra do Oráculo muda todo dia. Os dois dão influência."],
  ["/membros/chat", "Converse com o Conselho. Use ⋯ ao lado de uma mensagem para denunciar. Nunca passe senha ou Pix."],
  ["/membros/ranking", "Influência dos últimos 30 dias. Nível Sábio vota com +1, Oráculo com +2. O top 10 entra no Conselho de Roteiro."],
  ["/membros/ideias", "Mande ideias e roteiros. Se entrar na história, seu @ vai nos créditos e você ganha +130 de influência."],
  ["/membros/videos", "Episódios que chegam aqui antes do Instagram para quem apoia."],
  ["/membros", "Sua base. Novidades da história e o que só apoiadores veem."],
  ["/apoiar", "Planos por Pix, sem renovação automática. Apoiadores leem antes e votam com mais peso."],
  ["/criadores", "Mural de quem já teve ideia usada na história. Seu @ pode ser o próximo."],
  ["/", "Esta é a Encruzilhada. O caminho mais votado vira o próximo episódio."],
];

/** Telas de formulário: o Sistema guarda os avisos para depois, para não cobrir o botão. */
const SILENT = ["/entrar", "/cadastrar", "/recuperar", "/nova-senha", "/bem-vindo", "/auth"];

function tipFor(path: string) {
  return TIPS.find(([p]) => (p === "/" ? path === "/" : path.startsWith(p)))?.[1] ?? null;
}

const store = {
  get(k: string) {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      /* navegação privada: tudo bem */
    }
  },
};

/** Texto que aparece letra por letra, como a mensagem do Sistema nos animes. */
function Typed({ text }: { text: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setN(text.length), 0);
      return () => clearTimeout(t);
    }
    const t = setInterval(() => setN((v) => (v >= text.length ? v : v + 2)), 18);
    return () => clearInterval(t);
  }, [text]);
  return (
    <span className={n < text.length ? "caret" : ""}>
      <span aria-hidden="true">{text.slice(0, n)}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

export function SystemHUD({
  sb,
  user,
  initial,
}: {
  sb: PublicSupabase;
  user: { username: string; emailConfirmed: boolean; onboarded: boolean } | null;
  initial: MissionState | null;
}) {
  const pathname = usePathname();
  const [state, setState] = useState<MissionState | null>(initial);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [queue, setQueue] = useState<Toast[]>([]);
  const [levelUp, setLevelUp] = useState<string | null>(null);
  const [floatText, setFloatText] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const prevDone = useRef<Set<string>>(new Set((initial?.missions ?? []).filter((m) => m.done).map((m) => m.id)));
  const seq = useRef(0);

  const push = useCallback((title: string, text: string, tone: Toast["tone"] = "info") => {
    seq.current += 1;
    const t = { id: seq.current, title, text, tone };
    setQueue((q) => [...q, t]);
  }, []);

  const silent = SILENT.some((p) => pathname.startsWith(p));

  // Um aviso por vez (e nenhum em cima de formulário de login/cadastro).
  useEffect(() => {
    if (toast || queue.length === 0 || silent) return;
    const t = setTimeout(() => {
      setToast(queue[0]);
      setQueue((q) => q.slice(1));
    }, 0);
    return () => clearTimeout(t);
  }, [toast, queue, silent]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), Math.min(9000, 3500 + toast.text.length * 35));
    return () => clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async () => {
    if (!user) return;
    const { data } = await browserClient(sb).rpc("mc_my_missions");
    if (!data) return;
    const next = data as MissionState;
    for (const m of next.missions) {
      if (m.done && !m.claimed && !prevDone.current.has(m.id)) {
        push("Missão concluída", `${m.title}. Abra a janela de status para resgatar +${m.reward} de influência.`, "ok");
      }
    }
    prevDone.current = new Set(next.missions.filter((m) => m.done).map((m) => m.id));
    setState(next);
  }, [sb, user, push]);

  // Primeira visita, missões do dia e dica da página.
  useEffect(() => {
    // entrou pelo Google e ainda não escolheu o @: as boas-vindas vêm depois
    if (user && !user.onboarded) return;
    if (!store.get("sys:welcome")) {
      store.set("sys:welcome", "1");
      if (user) push("Sistema", `Jogador @${user.username} reconhecido. Bem-vindo ao Conselho UkeZaraa.`);
      else push("Sistema", "Nova presença detectada. Bem-vindo ao Conselho UkeZaraa. Crie sua conta para despertar como Jogador e receber missões.");
    }
    if (user && initial && !store.get(`sys:daily:${initial.day}`)) {
      store.set(`sys:daily:${initial.day}`, "1");
      const left = initial.missions.filter((m) => !m.claimed);
      if (left.length > 0) {
        const total = left.reduce((s, m) => s + m.reward, 0);
        push("Missões diárias", `${left.length} missões disponíveis hoje. Recompensa total: +${total} de influência.`);
      }
    }
    if (user && !user.emailConfirmed && !store.get("sys:confirm")) {
      store.set("sys:confirm", "1");
      push("Aviso", "Seu e-mail ainda não foi confirmado. Sem isso o Sistema não libera votos, chat e jogos.", "warn");
    }
    // só na montagem
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const tip = tipFor(pathname);
    if (tip && store.get("sys:mute-tips") !== "1" && !store.get(`sys:tip:${pathname.split("/").slice(0, 3).join("/")}`)) {
      store.set(`sys:tip:${pathname.split("/").slice(0, 3).join("/")}`, "1");
      const t = setTimeout(() => push("Guia", tip), 900);
      return () => clearTimeout(t);
    }
  }, [pathname, push]);

  // Confere missões a cada troca de página e quando alguma parte do site avisa.
  useEffect(() => {
    const t = setTimeout(() => void refresh(), 600);
    return () => clearTimeout(t);
  }, [pathname, refresh]);

  useEffect(() => {
    const onRefresh = () => void refresh();
    window.addEventListener("sistema:refresh", onRefresh);
    return () => window.removeEventListener("sistema:refresh", onRefresh);
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function claim(m: Mission) {
    setBusy(m.id);
    const before = state?.level ?? 0;
    const { data, error } = await browserClient(sb).rpc("mc_claim_mission", { p_id: m.id });
    setBusy(null);
    if (error) {
      push("Sistema", friendlyError(error), "warn");
      return;
    }
    const next = data as MissionState;
    setState(next);
    setFloatText(`+${(next.awarded ?? 0) + (next.bonus ?? 0)}`);
    setTimeout(() => setFloatText(null), 1100);
    if (next.bonus) push("Sequência", `${next.streak} dias seguidos! Bônus de +${next.bonus} de influência.`, "ok");
    if (next.level > before) {
      setLevelUp(LEVELS[next.level]?.name ?? "");
      setTimeout(() => setLevelUp(null), 2700);
    }
  }

  const claimable = state?.missions.filter((m) => m.done && !m.claimed).length ?? 0;
  const level = LEVELS[state?.level ?? 0] ?? LEVELS[0];
  const nextLevel = LEVELS[(state?.level ?? 0) + 1];
  const pct = nextLevel && state ? Math.max(3, Math.round(((state.points - level.min) / (nextLevel.min - level.min)) * 100)) : 100;
  const tip = tipFor(pathname);

  return (
    <>
      {/* aviso do Sistema */}
      {toast && (
        <div className={`pointer-events-none fixed right-4 z-[70] flex w-[min(25rem,calc(100vw-2rem))] justify-end ${open ? "top-20" : "bottom-[4.5rem]"}`} role="status" aria-live="polite">
          <button
            type="button"
            key={toast.id}
            onClick={() => setToast(null)}
            className="hud hud-in pointer-events-auto w-full px-5 py-4 text-left"
          >
            <span className={`hud-title ${toast.tone === "warn" ? "!text-fome" : toast.tone === "ok" ? "!text-musgo" : ""}`}>
              [ {toast.title} ]
            </span>
            <span className="mt-2 block text-[0.98rem] leading-snug">
              <Typed text={toast.text} />
            </span>
          </button>
        </div>
      )}

      {/* LEVEL UP */}
      {levelUp && (
        <div className="pointer-events-none fixed inset-0 z-[80] grid place-items-center bg-breu/60" aria-live="assertive">
          <div className="level-up text-center">
            <p className="hud-title">[ Sistema ]</p>
            <p className="font-display text-6xl font-extrabold uppercase italic text-osso md:text-8xl" style={{ textShadow: "0 0 30px rgba(159,220,255,.7)" }}>
              Level up
            </p>
            <p className="mt-2 font-mono text-lg uppercase tracking-[0.3em] text-ambar">{levelUp}</p>
          </div>
        </div>
      )}

      {/* janela de status */}
      {open && (
        <div
          id="janela-sistema"
          role="dialog"
          aria-label="Janela de status do Sistema"
          className="hud hud-in fixed bottom-24 right-4 z-[65] max-h-[72dvh] w-[min(25rem,calc(100vw-2rem))] overflow-y-auto p-5"
        >
          <div className="flex items-center justify-between">
            <p className="hud-title">[ Janela de status ]</p>
            <button type="button" onClick={() => setOpen(false)} className="px-2 text-ambar" aria-label="Fechar janela">✕</button>
          </div>

          {user && state ? (
            <>
              <div className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono text-sm">
                <span className="text-ambar/70">JOGADOR</span>
                <span>@{user.username}</span>
                <span className="text-ambar/70">NÍVEL</span>
                <span>{state.level} · {level.name}</span>
                <span className="text-ambar/70">INFLUÊNCIA</span>
                <span>{state.points} <span className="text-ambar/60">/ 30 dias</span></span>
                <span className="text-ambar/70">SEQUÊNCIA</span>
                <span>{state.streak} {state.streak === 1 ? "dia" : "dias"}{state.streak > 0 ? " ▲" : ""}</span>
              </div>
              <div className="mt-3 h-1.5 bg-ambar/15" aria-hidden="true">
                <div className="h-full bg-ambar shadow-[0_0_10px_rgba(159,220,255,.8)]" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 font-mono text-[0.7rem] text-ambar/60">
                {nextLevel ? `${nextLevel.min - state.points} para ${nextLevel.name}` : "nível máximo"}
              </p>

              <p className="hud-title mt-6">Missões diárias</p>
              <ul className="mt-3 space-y-3">
                {state.missions.map((m) => (
                  <li key={m.id} className="flex items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-1 grid h-4 w-4 shrink-0 place-items-center border text-[0.6rem] ${m.claimed ? "border-musgo bg-musgo text-breu" : m.done ? "border-ambar text-ambar" : "border-ambar/40"}`}
                    >
                      {m.claimed ? "✓" : m.done ? "!" : ""}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-bold ${m.claimed ? "text-ambar/50 line-through" : ""}`}>{m.title}</span>
                      <span className="block text-sm text-[#a9c6d6]">{m.description}</span>
                    </span>
                    {m.claimed ? (
                      <span className="font-mono text-xs text-musgo">+{m.reward}</span>
                    ) : m.done ? (
                      <button
                        type="button"
                        disabled={busy === m.id}
                        onClick={() => claim(m)}
                        className="pulse shrink-0 border border-ambar bg-ambar/15 px-2 py-1 font-mono text-xs text-ambar hover:bg-ambar hover:text-breu"
                      >
                        RESGATAR +{m.reward}
                      </button>
                    ) : (
                      <Link href={m.href} onClick={() => setOpen(false)} className="shrink-0 font-mono text-xs text-ambar/80 no-underline hover:text-ambar">
                        IR →
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              {!state.eligible && (
                <p className="mt-4 border-l-2 border-fome pl-3 text-sm text-[#ffc2c9]">
                  Contas novas ou sem e-mail confirmado ainda não ganham influência. O Sistema libera após 24 horas.
                </p>
              )}
              <p className="mt-4 font-mono text-[0.7rem] text-ambar/50">Missões reiniciam à meia-noite. 7 dias seguidos = +30.</p>
            </>
          ) : (
            <div className="mt-4">
              <p>Jogador não identificado.</p>
              <p className="mt-2 text-sm text-[#a9c6d6]">
                Crie sua conta para receber missões diárias, ganhar influência e decidir o rumo das histórias.
              </p>
              <div className="mt-4 flex gap-2">
                <Link href="/cadastrar" onClick={() => setOpen(false)} className="border border-ambar bg-ambar px-3 py-1.5 font-mono text-xs font-bold text-breu no-underline">
                  DESPERTAR
                </Link>
                <Link href="/entrar" onClick={() => setOpen(false)} className="border border-ambar/60 px-3 py-1.5 font-mono text-xs text-ambar no-underline">
                  ENTRAR
                </Link>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 border-t border-ambar/20 pt-3 font-mono text-[0.7rem]">
            {tip && (
              <button type="button" onClick={() => push("Guia", tip)} className="text-ambar/80 hover:text-ambar">
                ? AJUDA DESTA PÁGINA
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const muted = store.get("sys:mute-tips") === "1";
                store.set("sys:mute-tips", muted ? "0" : "1");
                push("Sistema", muted ? "Dicas ligadas." : "Dicas desligadas. Você ainda pode pedir ajuda aqui.");
              }}
              className="text-ambar/50 hover:text-ambar"
            >
              DICAS AUTOMÁTICAS
            </button>
          </div>
        </div>
      )}

      {/* botão do Sistema */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="janela-sistema"
        aria-label={claimable > 0 ? `Sistema: ${claimable} recompensa(s) para resgatar` : "Abrir janela do Sistema"}
        className="hud fixed bottom-4 right-4 z-[65] flex items-center gap-2 px-4 py-3"
      >
        <span className="hud-title !tracking-[0.2em]">Sistema</span>
        {claimable > 0 && <span className="animate-pulse bg-ambar px-1.5 font-mono text-xs font-bold text-breu">{claimable}</span>}
        {floatText && <span className="float-up absolute -top-2 right-3 font-mono text-sm font-bold text-musgo">{floatText}</span>}
      </button>
    </>
  );
}

/** Avisa o Sistema para conferir as missões (depois de ler, votar, jogar…). */
export function pingSystem() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("sistema:refresh"));
}
