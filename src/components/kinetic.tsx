/** Título que entra palavra por palavra (só CSS; repete a cada troca de página). */
export function Kinetic({ text, startAt = 0 }: { text: string; startAt?: number }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <span className="kinetic" aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden="true">
          <span style={{ "--i": i + startAt } as React.CSSProperties}>{w}</span>
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
