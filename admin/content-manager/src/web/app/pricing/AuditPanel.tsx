import { useMemo, useState } from 'react';
import type { PricingAuditResponse, PricingState } from '../../api/pricing.ts';
import { Badge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import {
  PRICING_STATE_LABELS,
  PRICING_STATE_TONES,
  formatClp,
  warningLabel,
} from './pricingView.ts';

export function AuditPanel({ audit }: { audit: PricingAuditResponse }): React.ReactElement {
  const [stateFilter, setStateFilter] = useState<'all' | PricingState>('all');
  const [categoryFilter, setCategoryFilter] = useState('');

  const items = useMemo(() => {
    const needle = categoryFilter.trim().toLowerCase();
    return audit.items.filter(
      (item) =>
        (stateFilter === 'all' || item.state === stateFilter) &&
        (!needle || item.category.toLowerCase().includes(needle))
    );
  }, [audit.items, stateFilter, categoryFilter]);

  return (
    <section className="cm-card" aria-label="Auditoría de precios">
      <div className="cm-card__header">
        <h2>Auditoría de márgenes</h2>
        <div className="pricing-filters">
          <label className="cm-field">
            <span className="cm-field__label">Estado</span>
            <select
              aria-label="Filtrar por estado"
              value={stateFilter}
              onChange={(event) =>
                setStateFilter(event.currentTarget.value as 'all' | PricingState)
              }
            >
              <option value="all">Todos</option>
              {(Object.keys(PRICING_STATE_LABELS) as PricingState[]).map((state) => (
                <option key={state} value={state}>
                  {PRICING_STATE_LABELS[state]} ({audit.summary.by_state[state]})
                </option>
              ))}
            </select>
          </label>
          <label className="cm-field">
            <span className="cm-field__label">Categoría</span>
            <input
              aria-label="Filtrar por categoría"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.currentTarget.value)}
              placeholder="ej. aseo"
            />
          </label>
        </div>
      </div>
      <p className="pricing-hint">
        {items.length} de {audit.items.length} producto(s) listados · Piso = ceil(costo × (1 +{' '}
        {audit.settings.min_markup_percent}%) ) + $
        {audit.settings.fixed_fee_clp.toLocaleString('es-CL')}
      </p>
      {items.length === 0 ? (
        <EmptyState
          icon="sliders"
          title="Sin productos para este filtro"
          description="Ajusta el filtro o registra costos/mapeos en la pestaña Mapeo."
        />
      ) : (
        <div className="cm-table-wrap">
          <table className="cm-table">
            <thead>
              <tr>
                <th>Producto</th>
                <th className="is-num">Precio efectivo</th>
                <th className="is-num">Costo</th>
                <th className="is-num">Piso</th>
                <th className="is-num">Margen</th>
                <th className="is-num">Desc. máximo</th>
                <th>Estado</th>
                <th>Advertencias</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.product_id}>
                  <td>
                    <div className="pricing-product-name">{item.name}</div>
                    <div className="pricing-product-meta">
                      {item.product_id}
                      {item.category ? ` · ${item.category}` : ''}
                    </div>
                  </td>
                  <td className="is-num">{formatClp(item.effective_price)}</td>
                  <td className="is-num">{formatClp(item.cost)}</td>
                  <td className="is-num">{formatClp(item.floor)}</td>
                  <td className="is-num">{formatClp(item.margin)}</td>
                  <td className="is-num">{formatClp(item.max_discount)}</td>
                  <td>
                    <Badge tone={PRICING_STATE_TONES[item.state]}>
                      {PRICING_STATE_LABELS[item.state]}
                    </Badge>
                  </td>
                  <td>
                    {item.warnings.length === 0
                      ? '—'
                      : item.warnings.map((warning) => warningLabel(warning)).join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
