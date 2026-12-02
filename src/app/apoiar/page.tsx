import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/lib/auth";
import { getPlans } from "@/lib/data/public";
import { brl, dateOnly } from "@/lib/format";
import { PlanButton } from "./plan-button";
import { Kinetic } from "@/components/kinetic";

export const metadata: Metadata = { title: "Apoiar o canal" };

export default async function Page() {
  const [viewer, plans] = await Promise.all([getViewer(), getPlans()]);

  return (
    <div className="pt-14">
      <p className="kicker"><span className="text-osso">07</span> Apoiar</p>
      <h1 className="mt-4 max-w-4xl text-5xl md:text-7xl" style={{ fontVariationSettings: '"wdth" 72' }}>
        <Kinetic text="Apoie o UkeZaraa e ganhe mais força no Conselho." />
      </h1>
      <p className="mt-4 max-w-2xl text-nevoa">
        Cada plano vale por 30 dias e é pago uma vez por Pix. Nada é cobrado sozinho: quando acabar, você escolhe se renova.
        Pagar de novo antes do fim soma mais 30 dias.
      </p>

      {viewer?.membership && (
        <p className="mt-6 inline-block border-l-2 border-musgo bg-musgo/10 px-4 py-3">
          Seu plano está ativo até {dateOnly(viewer.membership.expires_at)}.
        </p>
      )}

      <div className="mt-12 grid gap-5 md:grid-cols-3">
        {plans.map((p) => {
          const highlight = p.tier === 2;
          return (
            <section key={p.id} className={`relative flex flex-col gap-4 p-7 ${highlight ? "bg-osso text-breu" : "frame"}`} data-reveal="up" style={{ "--d": `${p.tier * 90}ms` } as React.CSSProperties}>
              {highlight && <span className="tag absolute right-4 top-4">Mais escolhido</span>}
              <p className="font-mono text-xs uppercase tracking-[0.15em] opacity-60">Nível {p.tier}</p>
              <h2 className="text-4xl font-extrabold uppercase">{p.name}</h2>
              <p>
                <span className="font-display text-4xl font-extrabold">{brl(p.price_cents)}</span>
                <span className="opacity-60"> por {p.duration_days} dias</span>
              </p>
              <ul className="space-y-2">
                {p.perks.map((perk) => (
                  <li key={perk} className="flex gap-2">
                    <span aria-hidden="true" className={highlight ? "" : "text-ambar"}>▸</span>
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-4">
                {viewer ? (
                  viewer.tier > p.tier ? (
                    <p className="opacity-60">Seu plano atual já inclui tudo isso.</p>
                  ) : (
                    <PlanButton planId={p.id} dark={highlight} label={viewer.tier === p.tier ? "Renovar com Pix" : "Apoiar com Pix"} />
                  )
                ) : (
                  <Link href="/entrar?next=/apoiar" className={`btn ${highlight ? "bg-breu text-osso before:bg-fome" : "btn-primary"}`}>Entrar para apoiar</Link>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <p className="mt-8 max-w-2xl text-[0.95rem] text-nevoa">
        O pagamento é processado pelo Mercado Pago. O site nunca vê nem guarda dados do seu banco.
        Menores de 18 anos só podem apoiar com autorização do responsável.
      </p>
    </div>
  );
}
