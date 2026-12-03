import type { Metadata } from "next";
import Link from "next/link";
import { googleClientId, googleLoginEnabled, publicSupabaseConfig } from "@/lib/config";
import { GoogleIdButton } from "@/components/google-id-button";
import { GoogleButton, OrDivider } from "@/components/google-button";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Criar conta" };

export default function Page() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Criar conta</h1>
      {googleLoginEnabled() && (
        <>
          {googleClientId() ? (
            <GoogleIdButton sb={publicSupabaseConfig()} clientId={googleClientId()} next="/membros" mode="signup" />
          ) : (
            <GoogleButton sb={publicSupabaseConfig()} next="/membros" label="Criar conta com Google" />
          )}
          <p className="mt-2 text-sm text-nevoa">Sem e-mail de confirmação: o Google já confirma. Você escolhe seu @ no próximo passo.</p>
          <OrDivider />
        </>
      )}
      <SignUpForm />
      <p className="mt-6 text-nevoa">
        Já tem conta? <Link href="/entrar" className="text-osso">Entrar</Link>
      </p>
    </>
  );
}
