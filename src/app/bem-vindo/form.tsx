"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form-bits";
import { completeOnboardingAction, type OnboardingState } from "./actions";

export function OnboardingForm({ next }: { next: string }) {
  const [state, action] = useActionState<OnboardingState, FormData>(completeOnboardingAction, undefined);
  const f = state?.fields ?? {};
  return (
    <form action={action} key={state?.nonce} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="username">Seu @ no Conselho</label>
        <input className="field" id="username" name="username" required minLength={3} maxLength={25}
          pattern="@?[a-zA-Z0-9_.]{3,24}" autoComplete="username" placeholder="ex.: mestre_da_teia" defaultValue={f.username} />
        <p className="mt-1 text-sm text-[#a9c6d6]">Aparece no chat, no ranking e nos créditos. Não use seu nome completo se não quiser.</p>
      </div>
      <div>
        <label className="label" htmlFor="display_name">Nome que aparece no site</label>
        <input className="field" id="display_name" name="display_name" required maxLength={40} placeholder="ex.: Mestre da Teia" defaultValue={f.display_name} />
      </div>
      <div>
        <label className="label" htmlFor="instagram">Seu @ no Instagram (opcional)</label>
        <input className="field" id="instagram" name="instagram" maxLength={31} placeholder="@seuperfil" defaultValue={f.instagram} />
      </div>
      <label className="flex gap-3 text-[0.95rem]">
        <input type="checkbox" name="age" required defaultChecked={f.age === "on"} className="mt-1 size-4 accent-ambar" />
        <span>Tenho 18 anos ou mais, ou meu responsável sabe e autorizou que eu participe e apoie com Pix.</span>
      </label>
      <label className="flex gap-3 text-[0.95rem]">
        <input type="checkbox" name="terms" required defaultChecked={f.terms === "on"} className="mt-1 size-4 accent-ambar" />
        <span>Li e aceito os <Link href="/termos" target="_blank">termos e a política de privacidade</Link>.</span>
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText="Salvando…">Despertar como Jogador</SubmitButton>
    </form>
  );
}
