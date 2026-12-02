import type { Metadata } from "next";
import { requireViewer } from "@/lib/auth";
import { NewPasswordForm } from "../forms";

export const metadata: Metadata = { title: "Senha nova" };

export default async function Page() {
  await requireViewer("/nova-senha");
  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Crie uma senha nova</h1>
      <NewPasswordForm />
    </>
  );
}
