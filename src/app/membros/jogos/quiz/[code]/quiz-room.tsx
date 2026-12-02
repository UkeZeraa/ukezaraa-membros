"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { browserClient, friendlyError, type PublicSupabase } from "@/lib/supabase/browser";
import { pingSystem } from "@/components/system-hud";

export type QuizPlayer = { username: string; score: number; correct: number; answered_now: boolean; me: boolean; host: boolean };

export type QuizState = {
  room_id: string;
  code: string;
  status: "lobby" | "playing" | "finished" | "cancelled";
  phase: "lobby" | "countdown" | "question" | "reveal" | "finished" | "cancelled";
  host: string;
  is_host: boolean;
  joined: boolean;
  round: number | null;
  rounds: number;
  round_seconds: number;
  deadline: string | null;
  next_at: string | null;
  server_now: string;
  question: {
    prompt: string;
    options: string[];
    topic: string | null;
    my_choice: number | null;
    my_points: number | null;
    correct: number | null;
  } | null;
  players: QuizPlayer[];
};

// Cor + forma: dá para jogar sem depender só da cor.
const OPTION_STYLE = [
  { bg: "#ecebe6", fg: "#08080a", shape: "◆" },
  { bg: "#9fdcff", fg: "#06141d", shape: "●" },
  { bg: "#3a3a42", fg: "#ecebe6", shape: "▲" },
  { bg: "#16161a", fg: "#ecebe6", shape: "■" },
];

export function QuizRoom({ sb, initial }: { sb: PublicSupabase; initial: QuizState }) {
  const router = useRouter();
  const [s, setS] = useState<QuizState>(initial);
  const [offset, setOffset] = useState(() => Date.parse(initial.server_now) - Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<{ round: number; choice: number } | null>(null);
  const [rounds, setRounds] = useState(8);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    const { data, error: err } = await browserClient(sb).rpc("mc_quiz_state", { p_room: initial.room_id });
    if (err) {
      setError(friendlyError(err));
      return;
    }
    const next = data as QuizState;
    setOffset(Date.parse(next.server_now) - Date.now());
    setS(next);
  }, [sb, initial.room_id]);

  const refreshSoon = useCallback(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void refresh(), 400);
  }, [refresh]);

  // Tempo real: entrou alguém, mudou placar, a partida começou ou acabou.
  useEffect(() => {
    const supabase = browserClient(sb);
    const channel = supabase
      .channel(`quiz:${initial.room_id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "mc_game_players", filter: `room_id=eq.${initial.room_id}` }, refreshSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "mc_game_rooms", filter: `id=eq.${initial.room_id}` }, refreshSoon)
      .subscribe();
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5000);
    return () => {
      clearInterval(poll);
      if (debounce.current) clearTimeout(debounce.current);
      void supabase.removeChannel(channel);
    };
  }, [sb, initial.room_id, refresh, refreshSoon]);

  // Pede o próximo estado exatamente quando a fase vira (pelo relógio do servidor).
  useEffect(() => {
    if (!s.next_at) return;
    const wait = Date.parse(s.next_at) - (Date.now() + offset) + 250;
    const t = setTimeout(() => void refresh(), Math.max(150, wait));
    return () => clearTimeout(t);
  }, [s.next_at, offset, refresh]);

  // Relógio da tela durante a partida.
  useEffect(() => {
    if (s.status !== "playing") return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [s.status]);

  async function call(fn: string, args: Record<string, unknown>, after?: () => void) {
    setBusy(true);
    setError("");
    const { error: err } = await browserClient(sb).rpc(fn, args);
    setBusy(false);
    if (err) {
      setError(friendlyError(err));
      return false;
    }
    after?.();
    await refresh();
    return true;
  }

  async function answer(choice: number) {
    if (s.round == null || picked?.round === s.round || s.question?.my_choice != null) return;
    setPicked({ round: s.round, choice });
    const ok = await call("mc_quiz_answer", { p_room: s.room_id, p_round: s.round, p_choice: choice });
    if (!ok) setPicked(null);
    else pingSystem();
  }

  async function invite() {
    const { error: err } = await browserClient(sb).rpc("mc_send_message", {
      p_room: "jogos",
      p_body: `Bora jogar? Partida #${s.code} na Arena do Quiz`,
    });
    setNotice(err ? friendlyError(err) : "Convite enviado no chat #Jogos.");
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(s.code);
      setNotice("Código copiado.");
    } catch {
      setNotice(`O código é ${s.code}.`);
    }
  }

  const serverNow = now + offset;
  const secondsLeft = (iso: string | null) => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - serverNow) / 1000)) : 0);
  const q = s.question;
  const myChoice = q?.my_choice ?? (picked && picked.round === s.round ? picked.choice : null);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-labelledby="quiz-title" className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 id="quiz-title" className="text-5xl">Arena do Quiz</h1>
          <p className="text-nevoa">
            Partida <span className="font-bold text-osso">#{s.code}</span> · de @{s.host}
          </p>
        </div>

        {error && <p role="alert" className="mt-4 border border-fome/50 bg-fome/10 px-3 py-2">{error}</p>}
        {notice && <p role="status" className="mt-4 text-musgo">{notice}</p>}

        {s.phase === "lobby" && (
          <div className="frame mt-8 p-6 md:p-8">
            <p className="text-2xl font-bold">Esperando a galera…</p>
            <p className="mt-2 text-nevoa">
              Passe o código <span className="font-bold text-osso">{s.code}</span> ou chame no chat. Quando todo mundo entrar, quem
              criou começa.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {!s.joined && (
                <button type="button" disabled={busy} onClick={() => call("mc_quiz_join", { p_code: s.code })} className="btn btn-primary">
                  Entrar na partida
                </button>
              )}
              <button type="button" onClick={copyCode} className="btn btn-ghost">Copiar código</button>
              {s.joined && <button type="button" onClick={invite} className="btn btn-ghost">Chamar no chat #Jogos</button>}
            </div>
            {s.is_host && (
              <div className="mt-8 flex flex-wrap items-end gap-3 border-t border-veu pt-6">
                <div>
                  <label htmlFor="rounds" className="label">Perguntas</label>
                  <select id="rounds" value={rounds} onChange={(e) => setRounds(Number(e.target.value))} className="field w-32">
                    <option value={5}>5 (rápida)</option>
                    <option value={8}>8</option>
                    <option value={12}>12 (longa)</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => call("mc_quiz_start", { p_room: s.room_id, p_rounds: rounds })}
                  className="btn btn-primary"
                >
                  Começar agora
                </button>
                {s.players.length < 2 && <p className="w-full text-sm text-nevoa">Sozinho vale como treino: pontos de influência só com 2 ou mais jogando.</p>}
              </div>
            )}
            {s.joined && (
              <button
                type="button"
                onClick={() => call("mc_quiz_leave", { p_room: s.room_id }, () => router.push("/membros/jogos"))}
                className="mt-6 text-sm text-nevoa underline"
              >
                {s.is_host ? "Cancelar partida" : "Sair da partida"}
              </button>
            )}
          </div>
        )}

        {s.phase === "countdown" && (
          <div className="mt-8 grid place-items-center border border-veu py-20" aria-live="assertive">
            <p className="text-nevoa">Primeira pergunta em</p>
            <p className="font-display text-9xl font-extrabold italic text-osso" suppressHydrationWarning>{secondsLeft(s.next_at)}</p>
          </div>
        )}

        {(s.phase === "question" || s.phase === "reveal") && q && (
          <div className="mt-8">
            <div className="flex justify-between text-sm text-nevoa">
              <span>Pergunta {s.round} de {s.rounds}{q.topic ? ` · ${q.topic}` : ""}</span>
              <span aria-live="off" suppressHydrationWarning>{s.phase === "question" ? `${secondsLeft(s.deadline)}s` : "tempo esgotado"}</span>
            </div>
            <div className="tug mt-2" aria-hidden="true">
              <span
                suppressHydrationWarning
                style={{
                  width: `${s.phase === "question" && s.deadline ? Math.max(0, Math.min(100, ((Date.parse(s.deadline) - serverNow) / (s.round_seconds * 1000)) * 100)) : 0}%`,
                  background: "var(--color-ambar)",
                  transition: "width 200ms linear",
                }}
              />
            </div>
            <h2 key={s.round} className="hud-in mt-6 text-3xl font-extrabold md:text-5xl">{q.prompt}</h2>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {q.options.map((opt, i) => {
                const st = OPTION_STYLE[i % OPTION_STYLE.length];
                const isMine = myChoice === i;
                const isRight = s.phase === "reveal" && q.correct === i;
                const dim = (s.phase === "reveal" && !isRight) || (s.phase === "question" && myChoice != null && !isMine);
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!s.joined || s.phase !== "question" || myChoice != null || busy}
                    onClick={() => answer(i)}
                    aria-pressed={isMine}
                    className="flex min-h-20 items-center gap-4 border border-veu px-5 py-4 text-left text-lg font-bold transition-[opacity,transform] hover:-translate-y-0.5 disabled:cursor-default disabled:hover:translate-y-0"
                    style={{
                      background: st.bg,
                      color: st.fg,
                      opacity: dim ? 0.35 : 1,
                      outline: isMine ? "4px solid var(--color-osso)" : undefined,
                      outlineOffset: 3,
                    }}
                  >
                    <span aria-hidden="true" className="text-2xl">{st.shape}</span>
                    <span className="flex-1">{opt}</span>
                    {isRight && <span className="text-sm">✔ certa</span>}
                  </button>
                );
              })}
            </div>
            <p className="mt-6 min-h-7 text-lg" aria-live="polite">
              {!s.joined
                ? "Você está assistindo."
                : s.phase === "question"
                  ? myChoice != null
                    ? "Resposta travada. Aguarde o tempo acabar…"
                    : "Escolha rápido: quanto antes, mais pontos."
                  : q.my_choice == null
                    ? "Não deu tempo de responder essa."
                    : q.my_choice === q.correct
                      ? `Acertou! +${q.my_points ?? 0} pontos`
                      : "Errou essa. Na próxima!"}
            </p>
          </div>
        )}

        {s.phase === "finished" && (
          <div className="frame mt-8 p-6 md:p-8">
            <p className="font-display text-6xl font-extrabold uppercase italic">Fim de jogo!</p>
            <ol className="mt-6 grid gap-3 sm:grid-cols-3">
              {s.players.slice(0, 3).map((p, i) => (
                <li key={p.username} className={` p-4 ${i === 0 ? "bg-osso text-breu" : "bg-carvao border border-veu"}`}>
                  <p className="text-sm font-bold">{i + 1}º lugar</p>
                  <p className="text-xl font-extrabold">@{p.username}</p>
                  <p>{p.score} pts · {p.correct} {p.correct === 1 ? "certa" : "certas"}</p>
                </li>
              ))}
            </ol>
            <p className="mt-6 text-nevoa">
              Pontos de influência já foram entregues (com 2+ jogadores): 1º 30 · 2º 20 · 3º 10 · quem acertou alguma 5.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/membros/jogos" className="btn btn-primary no-underline">Nova partida</Link>
              <Link href="/membros/ranking" className="btn btn-ghost no-underline">Ver ranking</Link>
            </div>
          </div>
        )}

        {s.phase === "cancelled" && (
          <div className="mt-8">
            <p className="text-xl">Essa partida foi cancelada.</p>
            <Link href="/membros/jogos" className="btn btn-primary mt-4 no-underline">Voltar aos jogos</Link>
          </div>
        )}
      </section>

      <aside aria-labelledby="placar">
        <h2 id="placar" className="text-xl font-bold">Placar</h2>
        <ol className="mt-3 divide-y divide-veu border-y border-veu">
          {s.players.map((p, i) => (
            <li key={p.username} className={`flex items-center justify-between gap-2 py-2 ${p.me ? "text-ambar" : ""}`}>
              <span className="min-w-0 truncate">
                <span className="mr-2 text-nevoa">{i + 1}.</span>@{p.username}
                {p.host && <span className="ml-1 text-xs text-nevoa">(anfitrião)</span>}
                {p.answered_now && <span className="ml-1 text-xs text-musgo" title="Já respondeu">✓</span>}
              </span>
              <span className="font-bold tabular-nums">{p.score}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm text-nevoa">{s.players.length} de até 20 jogadores</p>
      </aside>
    </div>
  );
}
