import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/lib/auth";
import { publicSupabaseConfig } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { TIER_NAMES } from "@/lib/format";
import { ChatRoom, type ChatMessage } from "./chat-room";

export const metadata: Metadata = { title: "Chat", robots: { index: false } };

type Room = { id: string; name: string; description: string | null; min_tier: number; council_only: boolean; can_read: boolean };

export default async function Page({ searchParams }: { searchParams: Promise<{ sala?: string }> }) {
  const viewer = await requireViewer("/membros/chat");
  const { sala } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.rpc("mc_my_rooms");
  const rooms = (data as Room[] | null) ?? [];
  const room = rooms.find((r) => r.id === sala && r.can_read) ?? rooms.find((r) => r.can_read);

  let messages: ChatMessage[] = [];
  if (room) {
    const { data: rows } = await supabase
      .from("mc_chat_messages")
      .select("id, room_id, user_id, username, tier, is_admin, body, hidden, created_at")
      .eq("room_id", room.id)
      .order("id", { ascending: false })
      .limit(60);
    messages = ((rows as ChatMessage[] | null) ?? []).reverse();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <aside aria-label="Salas" className="min-w-0">
        <h1 className="text-5xl">Chat</h1>
        <ul className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-2 lg:mx-0 lg:mt-6 lg:block lg:space-y-1 lg:overflow-visible lg:px-0 lg:pb-0">
          {rooms.map((r) => (
            <li key={r.id} className="shrink-0">
              {r.can_read ? (
                <Link
                  href={`/membros/chat?sala=${r.id}`}
                  aria-current={r.id === room?.id ? "page" : undefined}
                  className={`block whitespace-nowrap px-3 py-2 no-underline lg:whitespace-normal ${r.id === room?.id ? "bg-veu" : "bg-veu/30 hover:bg-veu/50 lg:bg-transparent"}`}
                >
                  <span className="font-bold"># {r.name}</span>
                  {r.description && <span className="hidden text-sm text-nevoa lg:block">{r.description}</span>}
                </Link>
              ) : (
                <span className="block whitespace-nowrap px-3 py-2 text-nevoa lg:whitespace-normal">
                  <span className="font-bold">🔒 {r.name}</span>
                  <span className="hidden text-sm lg:block">
                    {r.council_only ? (
                      <>Só para o top 10 do <Link href="/membros/ranking">ranking</Link></>
                    ) : (
                      <>Para apoiadores {TIER_NAMES[r.min_tier] ?? ""}+ · <Link href="/apoiar">apoiar</Link></>
                    )}
                  </span>
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-8 hidden border border-veu p-4 text-sm text-nevoa lg:block">
          <p className="font-bold text-osso">Regras rápidas</p>
          <ul className="mt-2 list-disc space-y-1 pl-4">
            <li>Sem ofensas, sem spoiler fora de #Teorias.</li>
            <li>Links não passam (proteção contra golpe).</li>
            <li>3 denúncias escondem a mensagem na hora.</li>
            <li>Nunca passe senha, Pix ou dados pessoais aqui.</li>
          </ul>
        </div>
      </aside>
      {room ? (
        <ChatRoom
          key={room.id}
          sb={publicSupabaseConfig()}
          room={{ id: room.id, name: room.name }}
          initial={messages}
          me={{ id: viewer.id, isAdmin: viewer.profile.role === "admin" }}
          canSend={viewer.emailConfirmed}
        />
      ) : (
        <p className="text-nevoa">Nenhuma sala disponível agora.</p>
      )}
    </div>
  );
}
