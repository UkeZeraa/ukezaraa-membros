import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { dateOnly, TIER_NAMES } from "@/lib/format";
import { SubNav } from "@/components/sub-nav";

const TABS = [
  { href: "/membros", label: "Base" },
  { href: "/membros/videos", label: "Vídeos" },
  { href: "/membros/chat", label: "Chat" },
  { href: "/membros/jogos", label: "Jogos" },
  { href: "/membros/ranking", label: "Ranking" },
  { href: "/membros/ideias", label: "Ideias e roteiros" },
  { href: "/membros/perfil", label: "Perfil" },
];

export default async function MembersLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  // Entrou pelo Google e ainda não escolheu o @: termina o cadastro primeiro.
  if (viewer.profile.onboarded === false) redirect("/bem-vindo");
  return (
    <div className="pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4">
        <div>
          <p className="kicker">Jogador</p>
          <p className="mt-2 font-display text-3xl font-extrabold uppercase" style={{ fontVariationSettings: '"wdth" 75' }}>
            {viewer.profile.display_name ?? viewer.profile.username}
          </p>
        </div>
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-nevoa">
          <span className={viewer.tier > 0 ? "text-ambar" : ""}>{TIER_NAMES[viewer.tier] ?? "Membro"}</span>
          {viewer.membership && <> · até {dateOnly(viewer.membership.expires_at)}</>}
        </p>
      </div>
      <SubNav items={TABS} label="Área do membro" />
      {!viewer.emailConfirmed && (
        <p role="alert" className="mt-6 border-l-2 border-ambar bg-ambar/10 px-4 py-3">
          Confirme seu e-mail para votar, conversar, jogar, enviar ideias e apoiar. Procure o link na caixa de entrada e no spam.
        </p>
      )}
      <div className="pt-10">{children}</div>
    </div>
  );
}
