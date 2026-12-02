import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { dateOnly, IDEA_KIND_LABEL, IDEA_STATUS_LABEL } from "@/lib/format";
import { IdeaForm } from "../forms";

export const metadata: Metadata = { title: "Ideias e roteiros", robots: { index: false } };

type Idea = {
  id: string;
  kind: string;
  title: string;
  status: string;
  credited_as: string | null;
  used_in: string | null;
  admin_note: string | null;
  created_at: string;
};

const STATUS_TONE: Record<string, string> = {
  usada: "text-musgo",
  aprovada: "text-ambar",
  recusada: "text-nevoa",
};

export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("mc_ideas")
    .select("id, kind, title, status, credited_as, used_in, admin_note, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  const ideas = (data as Idea[] | null) ?? [];

  return (
    <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section aria-labelledby="enviar">
        <h1 id="enviar" className="text-5xl">Mande sua ideia</h1>
        <p className="mt-3 max-w-[60ch] text-nevoa">
          Ideias, roteiros, personagens ou histórias novas. Quando uma ideia sua entra num episódio, seu @ aparece como criador
          no vídeo e no mural de criadores.
        </p>
        <div className="mt-8">
          <IdeaForm />
        </div>
      </section>
      <section aria-labelledby="minhas">
        <h2 id="minhas" className="text-2xl font-bold">Minhas ideias</h2>
        {ideas.length === 0 ? (
          <p className="mt-4 text-nevoa">Você ainda não mandou nenhuma. A primeira pode virar o próximo episódio.</p>
        ) : (
          <ul className="mt-4 divide-y divide-veu border-y border-veu">
            {ideas.map((i) => (
              <li key={i.id} className="py-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-bold">{i.title}</span>
                  <span className={STATUS_TONE[i.status] ?? ""}>{IDEA_STATUS_LABEL[i.status] ?? i.status}</span>
                </div>
                <p className="text-[0.95rem] text-nevoa">
                  {IDEA_KIND_LABEL[i.kind]} · {dateOnly(i.created_at)}
                  {i.used_in && <> · entrou em {i.used_in}</>}
                </p>
                {i.admin_note && <p className="mt-2 text-[0.95rem]">Recado do UkeZaraa: {i.admin_note}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
