"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, type ActionState } from "@/components/form-bits";
import { createPixAction } from "./actions";

export function PlanButton({ planId, label, dark = false }: { planId: string; label: string; dark?: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(createPixAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="plan" value={planId} />
      <SubmitButton pendingText="Gerando Pix…" className={dark ? "btn bg-breu text-osso before:bg-fome" : "btn btn-primary"}>{label}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
