"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { browserClient, friendlyError, type PublicSupabase } from "@/lib/supabase/browser";
import { TIER_NAMES, timeOnly } from "@/lib/format";
import { pingSystem } from "@/components/system-hud";

export type ChatMessage = {
  id: number;
  room_id: string;
  user_id: string;
  username: string;
  tier: number;
  is_admin: boolean;
  body: string;
  hidden: boolean;
  created_at: string;
};

const COLUMNS = "id, room_id, user_id, username, tier, is_admin, body, hidden, created_at";
const REASONS = [
  ["ofensa", "Ofensa"],
  ["spam", "Spam"],
  ["golpe", "Golpe"],
  ["spoiler", "Spoiler"],
] as const;

/** Transforma "#ABC234" em link para a partida da Arena. O resto é texto puro. */
function Body({ text }: { text: string }) {
  const parts = text.split(/(#[A-HJ-NP-Z2-9]{6}\b)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^#[A-HJ-NP-Z2-9]{6}$/.test(p) ? (
          <Link key={i} href={`/membros/jogos/quiz/${p.slice(1)}`} className="font-bold text-ambar">
            {p}
          </Link>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export function ChatRoom({
  sb,
  room,
  initial,
  me,
  canSend,
}: {
  sb: PublicSupabase;
  room: { id: string; name: string };
  initial: ChatMessage[];
  me: { id: string; isAdmin: boolean };
  canSend: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [live, setLive] = useState(false);
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const stickRef = useRef(true);
  const lastIdRef = useRef<number>(initial.at(-1)?.id ?? 0);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (incoming.length === 0) return;
    setMessages((prev) => {
      const byId = new Map(prev.map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      const next = [...byId.values()].sort((a, b) => a.id - b.id).slice(-200);
      lastIdRef.current = next.at(-1)?.id ?? lastIdRef.current;
      return next;
    });
  }, []);

  // Busca o que chegou depois da última mensagem (reconexão, ou se o tempo real cair).
  const catchUp = useCallback(async () => {
    const { data } = await browserClient(sb)
      .from("mc_chat_messages")
      .select(COLUMNS)
      .eq("room_id", room.id)
      .gt("id", lastIdRef.current)
      .order("id", { ascending: true })
      .limit(100);
    merge((data as ChatMessage[] | null) ?? []);
  }, [sb, room.id, merge]);

  useEffect(() => {
    const supabase = browserClient(sb);
    const channel = supabase
      .channel(`chat:${room.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "mc_chat_messages", filter: `room_id=eq.${room.id}` },
        (payload) => {
          const row = payload.new as ChatMessage | undefined;
          if (row && typeof row.id === "number") merge([row]);
        },
      )
      .subscribe((status) => {
        const ok = status === "SUBSCRIBED";
        setLive(ok);
        if (ok) void catchUp();
      });
    // Rede de segurança: se o tempo real não conectar, confere de tempos em tempos.
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void catchUp();
    }, 15000);
    return () => {
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [sb, room.id, merge, catchUp]);

  // Desce a conversa sozinho só se a pessoa já estava lá embaixo.
  useEffect(() => {
    const el = listRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  function onScroll() {
    const el = listRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    const { error: err } = await browserClient(sb).rpc("mc_send_message", { p_room: room.id, p_body: body });
    setSending(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    setText("");
    stickRef.current = true;
    void catchUp();
    pingSystem();
  }

  async function report(id: number, reason: string) {
    setMenuFor(null);
    const { error: err } = await browserClient(sb).rpc("mc_report_message", { p_id: id, p_reason: reason });
    setNotice(err ? friendlyError(err) : "Denúncia enviada. Obrigado por cuidar do Conselho.");
  }

  async function hide(id: number) {
    setMenuFor(null);
    const { error: err } = await browserClient(sb).rpc("mc_mod_hide_message", { p_id: id });
    if (err) setNotice(friendlyError(err));
    else void catchUp();
  }

  async function mute(userId: string, minutes: number, username: string) {
    setMenuFor(null);
    const { error: err } = await browserClient(sb).rpc("mc_mod_mute", { p_user: userId, p_minutes: minutes });
    setNotice(err ? friendlyError(err) : `@${username} silenciado por ${minutes >= 1440 ? `${minutes / 1440} dia(s)` : `${minutes} min`}.`);
  }

  return (
    <section aria-labelledby="sala" className="frame flex min-h-[70dvh] flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-veu px-4 py-3">
        <h2 id="sala" className="text-xl font-bold"># {room.name}</h2>
        <span className="text-sm text-nevoa" aria-live="polite">
          <span aria-hidden="true" className={`mr-1.5 inline-block h-2 w-2 rounded-full ${live ? "bg-musgo" : "bg-nevoa"}`} />
          {live ? "ao vivo" : "conectando…"}
        </span>
      </header>

      <ol
        ref={listRef}
        onScroll={onScroll}
        aria-label={`Mensagens de ${room.name}`}
        aria-live="polite"
        className="h-[58dvh] flex-1 space-y-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 && <li className="text-nevoa">Ninguém falou ainda. Comece a conversa!</li>}
        {messages.map((m) => {
          const mine = m.user_id === me.id;
          return (
            <li key={m.id} className="group relative">
              <p className="text-sm">
                <span className={`font-bold ${m.is_admin ? "text-fome" : mine ? "text-ambar" : ""}`}>@{m.username}</span>
                {m.is_admin && <span className="tag ml-2 text-fome">UkeZaraa</span>}
                {!m.is_admin && m.tier > 0 && (
                  <span className="tag ml-2 text-ambar">{TIER_NAMES[m.tier] ?? "Apoiador"}</span>
                )}
                <span className="ml-2 text-xs text-nevoa">{timeOnly(m.created_at)}</span>
              </p>
              <p className={`break-words ${m.hidden ? "italic text-nevoa" : ""}`}>
                {m.hidden ? m.body : <Body text={m.body} />}
              </p>
              {!m.hidden && !mine && (
                <div className="absolute right-0 top-0">
                  <button
                    type="button"
                    onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}
                    aria-expanded={menuFor === m.id}
                    aria-label={`Opções da mensagem de @${m.username}`}
                    className="rounded px-2 text-nevoa opacity-60 hover:bg-veu hover:opacity-100 focus:opacity-100 group-hover:opacity-100"
                  >
                    ⋯
                  </button>
                  {menuFor === m.id && (
                    <div className="absolute right-0 z-10 mt-1 w-48 border border-veu bg-noite p-2 text-sm shadow-xl">
                      <p className="px-2 pb-1 text-nevoa">Denunciar por</p>
                      {REASONS.map(([k, label]) => (
                        <button key={k} type="button" onClick={() => report(m.id, k)} className="block w-full rounded px-2 py-1 text-left hover:bg-veu">
                          {label}
                        </button>
                      ))}
                      {me.isAdmin && (
                        <>
                          <hr className="my-2 border-veu" />
                          <button type="button" onClick={() => hide(m.id)} className="block w-full rounded px-2 py-1 text-left text-fome hover:bg-veu">
                            Remover mensagem
                          </button>
                          <button type="button" onClick={() => mute(m.user_id, 60, m.username)} className="block w-full rounded px-2 py-1 text-left hover:bg-veu">
                            Silenciar 1 hora
                          </button>
                          <button type="button" onClick={() => mute(m.user_id, 1440, m.username)} className="block w-full rounded px-2 py-1 text-left hover:bg-veu">
                            Silenciar 1 dia
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <form onSubmit={send} className="border-t border-veu p-3">
        {notice && (
          <p role="status" className="mb-2 flex justify-between gap-2 text-sm text-musgo">
            {notice}
            <button type="button" onClick={() => setNotice("")} className="text-nevoa" aria-label="Fechar aviso">×</button>
          </p>
        )}
        {error && <p role="alert" className="mb-2 text-sm text-fome">{error}</p>}
        <p className="mb-2 text-xs text-nevoa lg:hidden">Sem ofensas, sem links, nunca passe senha ou Pix aqui.</p>
        {canSend ? (
          <div className="flex gap-2">
            <label htmlFor="msg" className="sr-only">Mensagem</label>
            <input
              id="msg"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              autoComplete="off"
              placeholder={`Mensagem em #${room.name}`}
              className="field"
            />
            <button type="submit" className="btn btn-primary" disabled={sending || !text.trim()}>
              {sending ? "…" : "Enviar"}
            </button>
          </div>
        ) : (
          <p className="text-sm text-nevoa">Confirme seu e-mail para conversar.</p>
        )}
      </form>
    </section>
  );
}
