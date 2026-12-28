import type { PricingCoverageResponse } from '../../api/pricing.ts';
import { Badge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { coveragePercent, formatClp, formatPercent } from './pricingView.ts';

// Plan 296 Fase 4a: dashboard de cobertura y margen por categoría. Deriva del
// mismo summary que la cabecera; una categoría sin costo se muestra explícita
// como «Sin cobertura» (nunca un margen 0% falso).

function CoverageCell({
  withCost,
  total,
}: {
  withCost: number;
  total: number;
}): React.ReactElement {
  if (withCost === 0) return <Badge tone="neutral">Sin cobertura</Badge>;
  return <span>{formatPercent(coveragePercent(withCost, total))}</span>;
}

export function CategoryDashboard({
  coverage,
}: {
  coverage: PricingCoverageResponse;
}): React.ReactElement {
  const rows = coverage.by_category ?? [];
  return (
    <section className="cm-card" aria-label="Dashboard por categoría">
      <div className="cm-card__header">
        <h2>Cobertura y margen por categoría</h2>
        <span className="pricing-hint">
          {rows.length} categoría(s) · {coverage.active_products} producto(s) activo(s)
        </span>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon="sliders"
          title="Sin categorías para mostrar"
          description="El desglose aparece cuando hay productos activos evaluados."
        />
      ) : (
        <div className="cm-table-wrap">
          <table className="cm-table">
            <thead>
              <tr>
                <th>Categoría</th>
                <th className="is-num">Activos</th>
                <th className="is-num">Con costo</th>
                <th className="is-num">Cobertura</th>
                <th className="is-num">Margen promedio</th>
                <th className="is-num">Mapeados</th>
                <th className="is-num">Bajo costo</th>
                <th className="is-num">Bajo piso</th>
                <th className="is-num">Riesgo promo</th>
                <th className="is-num">Vencidos</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ category, summary }) => (
                <tr key={category}>
                  <td className="pricing-product-name">{category}</td>
                  <td className="is-num">{summary.total}</td>
                  <td className="is-num">{summary.with_cost}</td>
                  <td className="is-num">
                    <CoverageCell withCost={summary.with_cost} total={summary.total} />
                  </td>
                  <td className="is-num">{formatClp(summary.average_margin)}</td>
                  <td className="is-num">{summary.mapped}</td>
                  <td className="is-num">{summary.by_state.bajo_costo}</td>
                  <td className="is-num">{summary.by_state.bajo_piso}</td>
                  <td className="is-num">{summary.by_state.riesgo_fin_promo}</td>
                  <td className="is-num">{summary.stale}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="pricing-product-name">Total</td>
                <td className="is-num">{coverage.summary.total}</td>
                <td className="is-num">{coverage.summary.with_cost}</td>
                <td className="is-num">
                  <CoverageCell
                    withCost={coverage.summary.with_cost}
                    total={coverage.summary.total}
                  />
                </td>
                <td className="is-num">{formatClp(coverage.summary.average_margin)}</td>
                <td className="is-num">{coverage.summary.mapped}</td>
                <td className="is-num">{coverage.summary.by_state.bajo_costo}</td>
                <td className="is-num">{coverage.summary.by_state.bajo_piso}</td>
                <td className="is-num">{coverage.summary.by_state.riesgo_fin_promo}</td>
                <td className="is-num">{coverage.summary.stale}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
