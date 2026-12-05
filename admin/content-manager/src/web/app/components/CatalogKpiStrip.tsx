export interface CatalogKpiMetrics {
  total: number;
  inStock: number;
  outOfStock: number;
  discounted: number;
  missingImage: number;
  sampled: boolean;
}

export function CatalogKpiStrip({
  metrics,
  inStockActive,
  outOfStockActive,
  discountedActive,
  missingImageActive,
  onShowAll,
  onToggleInStock,
  onToggleOutOfStock,
  onToggleDiscounted,
  onToggleMissingImage,
}: {
  metrics: CatalogKpiMetrics | null;
  inStockActive: boolean;
  outOfStockActive: boolean;
  discountedActive: boolean;
  missingImageActive: boolean;
  onShowAll: () => void;
  onToggleInStock: () => void;
  onToggleOutOfStock: () => void;
  onToggleDiscounted: () => void;
  onToggleMissingImage: () => void;
}): React.ReactElement | null {
  if (!metrics) return null;
  const allActive = !inStockActive && !outOfStockActive && !discountedActive && !missingImageActive;
  const scopeNote = metrics.sampled ? 'en esta página' : 'en catálogo activo';

  return (
    <div className="cm-segment-rail" role="group" aria-label="Resumen del catálogo">
      <button
        type="button"
        className={`cm-segment-tab${allActive ? ' is-active' : ''}`}
        aria-pressed={allActive}
        onClick={onShowAll}
        title="Mostrar todo el catálogo activo"
      >
        <span>Todos</span>
        <span className="cm-segment-tab__count">{metrics.total}</span>
      </button>

      <button
        type="button"
        className={`cm-segment-tab${inStockActive ? ' is-active' : ''}`}
        aria-pressed={inStockActive}
        onClick={onToggleInStock}
        title={`Solo disponibles (${scopeNote})`}
      >
        <span>En stock</span>
        <span className="cm-segment-tab__count">{metrics.inStock}</span>
      </button>

      <button
        type="button"
        className={`cm-segment-tab${metrics.outOfStock > 0 ? ' cm-segment-tab--danger' : ''}${
          outOfStockActive ? ' is-active' : ''
        }`}
        aria-pressed={outOfStockActive}
        onClick={onToggleOutOfStock}
        title={`Solo agotados (${scopeNote})`}
      >
        <span>Sin stock</span>
        <span className="cm-segment-tab__count">{metrics.outOfStock}</span>
      </button>

      <button
        type="button"
        className={`cm-segment-tab${discountedActive ? ' is-active' : ''}`}
        aria-pressed={discountedActive}
        onClick={onToggleDiscounted}
        title={`Solo ofertas con descuento (${scopeNote})`}
      >
        <span>Con descuento</span>
        <span className="cm-segment-tab__count">{metrics.discounted}</span>
      </button>

      <button
        type="button"
        className={`cm-segment-tab${metrics.missingImage > 0 ? ' cm-segment-tab--warning' : ''}${
          missingImageActive ? ' is-active' : ''
        }`}
        aria-pressed={missingImageActive}
        onClick={onToggleMissingImage}
        title={`Productos sin fotografía (${scopeNote})`}
      >
        <span>Sin imagen</span>
        <span className="cm-segment-tab__count">{metrics.missingImage}</span>
      </button>
    </div>
  );
}
