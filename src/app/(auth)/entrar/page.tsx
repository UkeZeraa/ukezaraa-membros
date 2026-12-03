import type { Metadata } from "next";
import Link from "next/link";
import { safeNextPath } from "@/lib/security";
import { googleClientId, googleLoginEnabled, publicSupabaseConfig } from "@/lib/config";
import { GoogleIdButton } from "@/components/google-id-button";
import { GoogleButton, OrDivider } from "@/components/google-button";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Entrar" };

const ERRORS: Record<string, string> = {
  link: "Esse link já foi usado ou expirou. Entre com sua senha ou peça um link novo.",
  google: "O login com Google foi cancelado ou não deu certo. Tente de novo.",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Entrar</h1>
      {params.erro && ERRORS[params.erro] && (
        <p role="alert" className="mb-4 border-l-2 border-fome bg-fome/10 px-3 py-2">{ERRORS[params.erro]}</p>
      )}
      {googleLoginEnabled() && (
        <>
          {googleClientId() ? (
            <GoogleIdButton sb={publicSupabaseConfig()} clientId={googleClientId()} next={next} />
          ) : (
            <GoogleButton sb={publicSupabaseConfig()} next={next} />
          )}
          <OrDivider />
        </>
      )}
      <SignInForm next={next} />
      <p className="mt-6 text-nevoa">
        Ainda não tem conta? <Link href="/cadastrar" className="text-osso">Criar conta grátis</Link>
      </p>
    </>
  );
}
