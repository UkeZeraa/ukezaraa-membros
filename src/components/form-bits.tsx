"use client";

import { useFormStatus } from "react-dom";

export type ActionState = { ok?: boolean; error?: string; message?: string; nonce?: number } | undefined;

export function SubmitButton({
  children,
  pendingText = "Enviando…",
  className = "btn btn-primary",
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state) return null;
  if (state.error) {
    return (
      <p role="alert" className="border-l-2 border-fome bg-fome/10 px-3 py-2 text-[0.95rem]">
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="status" className="border-l-2 border-musgo bg-musgo/10 px-3 py-2 text-[0.95rem]">
        {state.message}
      </p>
    );
  }
  return null;
}

/** Armadilha para robôs: campo invisível que humanos nunca preenchem. */
export function Honeypot() {
  return (
    <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
      <label>
        Deixe em branco
        <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
}
