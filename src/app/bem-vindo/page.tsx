import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Kinetic } from "@/components/kinetic";
import { requireViewer } from "@/lib/auth";
import { safeNextPath } from "@/lib/security";
import { OnboardingForm } from "./form";

export const metadata: Metadata = { title: "Bem-vindo", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const viewer = await requireViewer("/bem-vindo");
  const next = safeNextPath((await searchParams).next);
  if (viewer.profile.onboarded) redirect(next);

  return (
    <div className="relative grid gap-12 pt-12 md:grid-cols-[1fr_minmax(0,28rem)] md:pt-20">
      <div className="pointer-events-none absolute -inset-x-5 -top-10 h-[30rem] overflow-hidden opacity-70" aria-hidden="true">
        <div className="speedlines" />
      </div>
      <aside className="relative max-w-lg">
        <p className="kicker">Conta Google conectada</p>
        <h1 className="mt-4 text-5xl md:text-7xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          <Kinetic text="Último passo: escolha seu nome no Conselho." />
        </h1>
        <p className="mt-6 text-nevoa">
          Seu e-mail fica só com a gente. No site, todo mundo vê apenas o @ e o nome que você escolher aqui.
        </p>
      </aside>
      <section className="hud hud-in relative p-6 md:p-8">
        <p className="hud-title mb-4">[ Sistema · novo jogador ]</p>
        <OnboardingForm next={next} />
      </section>
    </div>
  );
}
