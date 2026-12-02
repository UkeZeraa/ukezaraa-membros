"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { voteAction } from "@/app/actions/vote";
import { FormMessage, type ActionState } from "./form-bits";
import { pingSystem } from "./system-hud";

export function VoteForm({ pollId, children }: { pollId: string; children: React.ReactNode }) {
  const [state, action] = useActionState<ActionState, FormData>(voteAction, undefined);
  useEffect(() => {
    if (state?.ok) pingSystem();
  }, [state]);
  return (
    <form action={action}>
        <input type="hidden" name="poll" value={pollId} />
        {children}
        <div className="mt-4">
          <FormMessage state={state} />
        </div>
    </form>
  );
}

export function VoteButton({ optionId, mine, tone }: { optionId: string; mine: boolean; tone: "a" | "b" }) {
  const { pending } = useFormStatus();
  const base = tone === "a" ? "bg-breu text-osso before:bg-fome" : "bg-osso text-breu before:bg-ambar";
  return (
    <button
      type="submit"
      name="option"
      value={optionId}
      disabled={pending || mine}
      className={`btn ${base} disabled:opacity-80`}
    >
      {mine ? "Seu voto está aqui" : pending ? "Votando…" : "Votar neste caminho"}
    </button>
  );
}
