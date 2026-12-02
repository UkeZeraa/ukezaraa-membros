import type { Metadata } from "next";
import Link from "next/link";
import { safeNextPath } from "@/lib/security";
import { SignInForm } from "../forms";

export const metadata: Metadata = { title: "Entrar" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; erro?: string }> }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Entrar</h1>
      {params.erro === "link" && (
        <p role="alert" className="mb-4 border border-fome/50 bg-fome/10 px-3 py-2">
          Esse link já foi usado ou expirou. Entre com sua senha ou peça um link novo.
        </p>
      )}
      <SignInForm next={next} />
      <p className="mt-6 text-nevoa">
        Ainda não tem conta? <Link href="/cadastrar" className="text-osso">Criar conta grátis</Link>
      </p>
    </>
  );
}
