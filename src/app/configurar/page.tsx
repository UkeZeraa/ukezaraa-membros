import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { configReport, isSupabaseConfigured } from "@/lib/config";
import { getViewer } from "@/lib/auth";

export const metadata: Metadata = { title: "Configuração", robots: { index: false } };

/**
 * Mostra quais variáveis de ambiente estão faltando (só os nomes, nunca os valores).
 * Aberta para todos só enquanto o Supabase não está configurado; depois, só para admin.
 */
export default async function Page() {
  if (isSupabaseConfigured()) {
    const viewer = await getViewer();
    if (viewer?.profile.role !== "admin") notFound();
  }

  const report = configReport();
  const missingRequired = report.filter((r) => r.required && !r.ok);

  return (
    <div className="max-w-3xl pt-8">
      <h1 className="text-4xl font-extrabold md:text-5xl">
        {missingRequired.length > 0 ? "O site está quase no ar." : "Configuração completa."}
      </h1>
      <p className="mt-4 text-nevoa">
        {missingRequired.length > 0
          ? "Faltam variáveis de ambiente na Vercel. Adicione as marcadas abaixo em Settings → Environment Variables, com o ambiente Production marcado, e faça um Redeploy sem cache."
          : "Todas as variáveis obrigatórias estão presentes."}
      </p>

      <ul className="mt-10 divide-y divide-veu border-y border-veu">
        {report.map((r) => (
          <li key={r.name} className="grid gap-1 py-4 sm:grid-cols-[2rem_minmax(0,1fr)]">
            <span aria-hidden="true" className={r.ok ? "text-musgo" : r.required ? "text-fome" : "text-ambar"}>
              {r.ok ? "✓" : "✗"}
            </span>
            <div>
              <p className="font-mono text-[0.95rem]">
                {r.name}
                <span className="ml-2 font-sans text-sm text-nevoa">
                  {r.ok ? "configurada" : r.required ? "falta, obrigatória" : "falta, opcional por enquanto"}
                </span>
              </p>
              <p className="text-sm text-nevoa">{r.help}</p>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-8 text-sm text-nevoa">
        As variáveis que começam com NEXT_PUBLIC_ só passam a valer depois de um build novo. Em Deployments, use Redeploy e
        desmarque “Use existing Build Cache”.
      </p>
    </div>
  );
}
