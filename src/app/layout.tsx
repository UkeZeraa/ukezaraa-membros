import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource/atkinson-hyperlegible/latin-400.css";
import "@fontsource/atkinson-hyperlegible/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "./globals.css";
import { getViewer } from "@/lib/auth";
import { isSupabaseConfigured, publicSupabaseConfig } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";
import { TIER_NAMES } from "@/lib/format";
import { MotionLayer } from "@/components/motion";
import { SiteNav } from "@/components/site-nav";
import { SystemHUD, type MissionState } from "@/components/system-hud";

export const metadata: Metadata = {
  title: {
    default: "Conselho UkeZaraa",
    template: "%s · Conselho UkeZaraa",
  },
  description: "Leia os capítulos, vote no rumo das histórias do UkeZaraa, jogue com o Conselho e assista antes.",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0e0e11",
};

const NAV = [
  { href: "/historias", label: "Histórias" },
  { href: "/episodios", label: "Episódios" },
  { href: "/#votacao", label: "Votação" },
  { href: "/membros/jogos", label: "Jogos" },
  { href: "/membros/chat", label: "Chat" },
  { href: "/membros/ranking", label: "Ranking" },
  { href: "/apoiar", label: "Apoiar" },
];

async function loadMissions(): Promise<MissionState | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.rpc("mc_my_missions");
    return (data as MissionState | null) ?? null;
  } catch {
    return null;
  }
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Todo o site é renderizado por requisição: precisa da sessão e do nonce do CSP.
  await connection();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const viewer = await getViewer();
  const missions = viewer ? await loadMissions() : null;

  const account = viewer ? (
    <span className="flex items-center gap-3">
      {viewer.profile.role === "admin" && (
        <Link href="/admin" className="font-mono text-[0.78rem] uppercase tracking-[0.14em] text-fome no-underline hover:text-osso">
          Painel
        </Link>
      )}
      <Link href="/membros" className="btn btn-ghost px-3 py-1.5 text-xs normal-case tracking-normal">
        @{viewer.profile.username}
        <span className="font-mono text-[0.65rem] uppercase text-nevoa">{TIER_NAMES[viewer.tier] ?? "Membro"}</span>
      </Link>
    </span>
  ) : (
    <Link href="/entrar" className="btn btn-primary px-4 py-1.5 text-xs">Entrar</Link>
  );

  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* liga as animações de rolagem antes da primeira pintura (sem JS, tudo aparece normal) */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[90] focus:bg-osso focus:px-3 focus:py-2 focus:text-breu">
          Pular para o conteúdo
        </a>
        <header className="sticky top-0 z-50 border-b border-veu/80 bg-noite/80 backdrop-blur-md">
          <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-6 px-5">
            <Link href="/" className="group flex items-baseline gap-2 no-underline">
              <span className="font-display text-2xl font-extrabold uppercase tracking-tight" style={{ fontVariationSettings: '"wdth" 75' }}>
                UkeZaraa
              </span>
              <span className="font-mono text-[0.7rem] uppercase tracking-[0.2em] text-nevoa transition-colors group-hover:text-ambar">
                {"// Conselho"}
              </span>
            </Link>
            <SiteNav items={NAV} account={account} />
          </div>
        </header>
        <main id="conteudo" className="mx-auto max-w-6xl px-5 pb-28">
          {children}
        </main>
        <footer className="border-t border-veu">
          <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 text-sm text-nevoa md:grid-cols-[1fr_auto]">
            <div>
              <p className="font-display text-xl font-extrabold uppercase text-osso" style={{ fontVariationSettings: '"wdth" 75' }}>
                As histórias seguem o caminho que o Conselho escolhe.
              </p>
              <p className="mt-2">
                Episódios no{" "}
                <a href="https://www.instagram.com/ukezaraa/" rel="noopener noreferrer" target="_blank">Instagram</a>,{" "}
                <a href="https://www.tiktok.com/@ukezaraaa" rel="noopener noreferrer" target="_blank">TikTok</a> e YouTube.
              </p>
            </div>
            <nav aria-label="Rodapé" className="flex flex-wrap gap-x-5 gap-y-2 font-mono text-xs uppercase tracking-[0.12em]">
              <Link href="/criadores" className="no-underline hover:text-osso">Criadores</Link>
              <Link href="/membros/ideias" className="no-underline hover:text-osso">Mandar ideia</Link>
              <Link href="/termos" className="no-underline hover:text-osso">Termos e privacidade</Link>
            </nav>
          </div>
        </footer>
        <MotionLayer />
        {isSupabaseConfigured() && (
          <SystemHUD
            sb={publicSupabaseConfig()}
            user={viewer ? { username: viewer.profile.username, emailConfirmed: viewer.emailConfirmed, onboarded: viewer.profile.onboarded !== false } : null}
            initial={missions}
          />
        )}
      </body>
    </html>
  );
}
