"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage, Honeypot, SubmitButton, type ActionState } from "@/components/form-bits";
import { Turnstile } from "@/components/turnstile";
import { requestResetAction, signInAction, signUpAction, updatePasswordAction } from "./actions";

export function SignInForm({ next }: { next: string }) {
  const [state, action] = useActionState<ActionState, FormData>(signInAction, undefined);
  return (
    <form action={action} className="relative space-y-4">
      <Honeypot />
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="email">E-mail</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </div>
      <div>
        <label className="label" htmlFor="password">Senha</label>
        <input className="field" id="password" name="password" type="password" autoComplete="current-password" required maxLength={72} />
      </div>
      <Turnstile resetKey={state?.nonce} />
      <FormMessage state={state} />
      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton pendingText="Entrando…">Entrar</SubmitButton>
        <Link href="/recuperar" className="text-nevoa">Esqueci a senha</Link>
      </div>
    </form>
  );
}

export function SignUpForm() {
  const [state, action] = useActionState<ActionState, FormData>(signUpAction, undefined);
  if (state?.ok) {
    return (
      <div className="space-y-3">
        <FormMessage state={state} />
        <p className="text-nevoa">Não chegou em 5 minutos? Olhe a pasta de spam ou promoções.</p>
      </div>
    );
  }
  return (
    <form action={action} className="relative space-y-4">
      <Honeypot />
      <div>
        <label className="label" htmlFor="username">Nome de usuário no Conselho</label>
        <input className="field" id="username" name="username" required minLength={3} maxLength={24}
          pattern="[a-zA-Z0-9_.]{3,24}" autoComplete="username" placeholder="ex.: mestre_da_teia" />
      </div>
      <div>
        <label className="label" htmlFor="instagram">Seu @ no Instagram (opcional)</label>
        <input className="field" id="instagram" name="instagram" maxLength={31} placeholder="@seuperfil" />
        <p className="mt-1 text-sm text-nevoa">É esse @ que aparece nos créditos quando sua ideia entra na história.</p>
      </div>
      <div>
        <label className="label" htmlFor="email">E-mail</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </div>
      <div>
        <label className="label" htmlFor="password">Senha (mínimo 10 caracteres)</label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
      </div>
      <label className="flex gap-3 text-[0.95rem]">
        <input type="checkbox" name="age" required className="mt-1 size-4 accent-ambar" />
        <span>Tenho 18 anos ou mais, ou meu responsável sabe e autorizou que eu participe e apoie com Pix.</span>
      </label>
      <label className="flex gap-3 text-[0.95rem]">
        <input type="checkbox" name="terms" required className="mt-1 size-4 accent-ambar" />
        <span>Li e aceito os <Link href="/termos" target="_blank">termos e a política de privacidade</Link>.</span>
      </label>
      <Turnstile resetKey={state?.nonce} />
      <FormMessage state={state} />
      <SubmitButton pendingText="Criando conta…">Criar conta</SubmitButton>
    </form>
  );
}

export function ResetForm() {
  const [state, action] = useActionState<ActionState, FormData>(requestResetAction, undefined);
  return (
    <form action={action} className="relative space-y-4">
      <Honeypot />
      <div>
        <label className="label" htmlFor="email">E-mail da conta</label>
        <input className="field" id="email" name="email" type="email" autoComplete="email" required maxLength={254} />
      </div>
      <Turnstile resetKey={state?.nonce} />
      <FormMessage state={state} />
      <SubmitButton pendingText="Enviando…">Enviar link</SubmitButton>
    </form>
  );
}

export function NewPasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(updatePasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="password">Senha nova</label>
        <input className="field" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Repita a senha nova</label>
        <input className="field" id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText="Salvando…">Salvar senha</SubmitButton>
    </form>
  );
}
