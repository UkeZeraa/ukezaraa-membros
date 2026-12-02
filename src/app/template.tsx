/**
 * O template é recriado a cada troca de página: a faixa diagonal corta a tela
 * (troca de cena de anime) e o conteúdo novo entra logo atrás.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="scene-wipe" aria-hidden="true">
        <i />
        <i />
      </div>
      <div className="scene">{children}</div>
    </>
  );
}
