/** Cabeçalho de seção numerado, estilo índice de mangá. */
export function SectionHead({
  n,
  kicker,
  title,
  id,
  children,
}: {
  n: string;
  kicker: string;
  title: string;
  id?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-veu pb-4" data-reveal="up">
      <div>
        <p className="kicker">
          <span className="text-osso">{n}</span> {kicker}
        </p>
        <h2 id={id} className="mt-3 text-4xl font-extrabold uppercase md:text-5xl">
          {title}
        </h2>
      </div>
      {children}
    </div>
  );
}
