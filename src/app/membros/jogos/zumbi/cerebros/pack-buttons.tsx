"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, type ActionState } from "@/components/form-bits";
import { buyPackAction } from "./actions";

function Metodo({ packId, method, label, pending, className }: { packId: string; method: "pix" | "card"; label: string; pending: string; className: string }) {
  const [state, action] = useActionState<ActionState, FormData>(buyPackAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="pack" value={packId} />
      <input type="hidden" name="method" value={method} />
      <SubmitButton pendingText={pending} className={className}>{label}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function PackButtons({ packId }: { packId: string }) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Metodo packId={packId} method="pix" label="Pagar com Pix" pending="Gerando Pix…" className="btn btn-primary py-2" />
      <Metodo packId={packId} method="card" label="Cartão" pending="Abrindo…" className="btn btn-ghost py-2" />
    </div>
  );
}
