import type { Metadata } from "next";
import Link from "next/link";
import { SignUpForm } from "../forms";

export const metadata: Metadata = { title: "Criar conta" };

export default function Page() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Criar conta</h1>
      <SignUpForm />
      <p className="mt-6 text-nevoa">
        Já tem conta? <Link href="/entrar" className="text-osso">Entrar</Link>
      </p>
    </>
  );
}
