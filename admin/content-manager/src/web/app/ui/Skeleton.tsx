export function TableSkeleton({
  rows = 6,
  label = 'Cargando…',
}: {
  rows?: number;
  label?: string;
}): React.ReactElement {
  return (
    <div className="cm-skeleton-wrap" aria-live="polite" aria-busy="true" aria-label={label}>
      <span className="cm-sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="cm-skeleton-row" aria-hidden="true">
          <span className="cm-skeleton cm-skeleton--thumb" />
          <span className="cm-skeleton cm-skeleton--text" style={{ flex: 2 }} />
          <span className="cm-skeleton cm-skeleton--text" style={{ flex: 1 }} />
          <span className="cm-skeleton cm-skeleton--pill" />
        </div>
      ))}
    </div>
  );
}
