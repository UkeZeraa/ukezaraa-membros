import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { dateOnly, IDEA_KIND_LABEL } from "@/lib/format";

export const metadata: Metadata = {
  title: "Criadores",
  description: "Membros do Conselho que tiveram ideias e roteiros usados nas histórias do UkeZaraa.",
};

type Credit = { credited_as: string; title: string; kind: string; used_in: string | null; updated_at: string };

export default async function Page() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("mc_creators_hall");
  const credits = (data as Credit[] | null) ?? [];

  return (
    <div className="pt-6">
      <h1 className="max-w-3xl text-5xl font-extrabold md:text-6xl" style={{ fontVariationSettings: '"wdth" 72' }}>
        Criadores da história
      </h1>
      <p className="mt-4 max-w-2xl text-nevoa">
        Cada nome aqui teve uma ideia, um personagem ou um roteiro usado num episódio do UkeZaraa.
      </p>

      {credits.length === 0 ? (
        <div className="mt-12 max-w-xl">
          <p>O primeiro nome deste mural pode ser o seu.</p>
          <Link href="/membros/ideias" className="btn btn-primary mt-6 no-underline">Mandar uma ideia</Link>
        </div>
      ) : (
        <ol className="mt-12 divide-y divide-veu border-y border-veu">
          {credits.map((c, i) => (
            <li key={`${c.credited_as}-${i}`} className="grid gap-1 py-5 md:grid-cols-[16rem_minmax(0,1fr)_12rem] md:items-baseline md:gap-6">
              <a
                href={`https://www.instagram.com/${c.credited_as}/`}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="font-display text-2xl font-extrabold no-underline hover:text-ambar"
              >
                @{c.credited_as}
              </a>
              <p>
                {c.title}
                <span className="text-nevoa"> · {IDEA_KIND_LABEL[c.kind] ?? "Ideia"}{c.used_in && ` em ${c.used_in}`}</span>
              </p>
              <p className="text-nevoa md:text-right">{dateOnly(c.updated_at)}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
