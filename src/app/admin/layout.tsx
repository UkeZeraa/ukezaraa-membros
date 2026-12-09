import { requireAdmin } from "@/lib/auth";
import { SubNav } from "@/components/sub-nav";

export const metadata = { title: "Painel", robots: { index: false } };

const TABS = [
  { href: "/admin", label: "Resumo" },
  { href: "/admin/historias", label: "Histórias e quadros" },
  { href: "/admin/conteudo", label: "Novidades e vídeos" },
  { href: "/admin/hub", label: "Episódios do Hub" },
  { href: "/admin/votacoes", label: "Votações e metas" },
  { href: "/admin/ideias", label: "Ideias" },
  { href: "/admin/membros", label: "Membros" },
  { href: "/admin/comunidade", label: "Chat e denúncias" },
  { href: "/admin/jogos", label: "Jogos e pontos" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="pt-8">
      <p className="kicker"><span className="text-fome">Painel</span> só você vê</p>
      <div className="mt-4">
        <SubNav items={TABS} label="Painel" />
      </div>
      <div className="pt-8">{children}</div>
    </div>
  );
}
