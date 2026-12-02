"use client";

import { useActionState } from "react";
import { FormMessage, Honeypot, SubmitButton, type ActionState } from "@/components/form-bits";
import { submitIdeaAction, updateProfileAction } from "./actions";

export function IdeaForm() {
  const [state, action] = useActionState<ActionState, FormData>(submitIdeaAction, undefined);
  return (
    <form action={action} key={state?.nonce} className="relative space-y-4">
      <Honeypot />
      <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <div>
          <label className="label" htmlFor="kind">Tipo</label>
          <select id="kind" name="kind" className="field" defaultValue="ideia">
            <option value="ideia">Ideia para a série</option>
            <option value="roteiro">Roteiro de episódio</option>
            <option value="personagem">Personagem</option>
            <option value="historia">História nova</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="title">Título</label>
          <input id="title" name="title" className="field" required minLength={3} maxLength={100} />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="body">Conte a sua ideia</label>
        <textarea id="body" name="body" className="field" rows={8} required minLength={20} maxLength={6000} />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText="Enviando…">Enviar ideia</SubmitButton>
    </form>
  );
}

export function ProfileForm({ displayName, instagram }: { displayName: string; instagram: string }) {
  const [state, action] = useActionState<ActionState, FormData>(updateProfileAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="display_name">Nome que aparece no site</label>
        <input id="display_name" name="display_name" className="field" defaultValue={displayName} required maxLength={40} />
      </div>
      <div>
        <label className="label" htmlFor="instagram">Seu @ no Instagram</label>
        <input id="instagram" name="instagram" className="field" defaultValue={instagram ? `@${instagram}` : ""} maxLength={31} placeholder="@seuperfil" />
        <p className="mt-1 text-sm text-nevoa">Usado nos créditos quando sua ideia entra na história.</p>
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText="Salvando…">Salvar perfil</SubmitButton>
    </form>
  );
}
