import { Kinetic } from "@/components/kinetic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid gap-12 pt-12 md:grid-cols-[1fr_minmax(0,26rem)] md:pt-20">
      <div className="pointer-events-none absolute -inset-x-5 -top-10 h-[30rem] overflow-hidden opacity-70" aria-hidden="true">
        <div className="speedlines" />
      </div>
      <aside className="relative max-w-lg">
        <p className="kicker">Conselho UkeZaraa</p>
        <p className="mt-4 font-display text-5xl font-extrabold uppercase leading-[0.95] md:text-7xl" style={{ fontVariationSettings: '"wdth" 72' }}>
          <Kinetic text="Quem entra no Conselho decide o próximo passo." />
        </p>
        <ul className="mt-8 space-y-2 font-mono text-sm text-nevoa" data-reveal="up">
          <li><span className="text-ambar">▸</span> Vote no caminho de cada episódio</li>
          <li><span className="text-ambar">▸</span> Missões diárias e influência</li>
          <li><span className="text-ambar">▸</span> Seu @ nos créditos quando a ideia entra na história</li>
        </ul>
      </aside>
      <section className="hud hud-in relative p-6 md:p-8">
        <p className="hud-title mb-4">[ Sistema · identificação ]</p>
        {children}
      </section>
    </div>
  );
}
