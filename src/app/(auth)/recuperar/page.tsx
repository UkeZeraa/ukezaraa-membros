import type { Metadata } from "next";
import { ResetForm } from "../forms";

export const metadata: Metadata = { title: "Esqueci a senha" };

export default function Page() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-bold">Esqueci a senha</h1>
      <p className="mb-6 text-nevoa">Mandamos um link para você criar uma senha nova.</p>
      <ResetForm />
    </>
  );
}
