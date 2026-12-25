import type { PaginatedResponse, ProductResponse } from '../../api/client.ts';
import type { CategoryRecord } from '../../../shared/schemas/category.ts';
import { Badge } from '../ui/Badge.tsx';
import { Icon } from '../ui/Icon.tsx';

export const BULK_ACTION_LABEL: Record<string, string> = {
  set_discount_percent: 'Descuento %',
  set_discount_fixed: 'Descuento fijo',
  set_price_delta_percent: 'Variar precio ±%',
  set_stock: 'Stock',
  set_category: 'Categoría',
};

export const BULK_FIELD_LABEL: Record<string, string> = {
  price: 'Precio',
  discount: 'Descuento',
  stock: 'Stock',
  category: 'Categoría',
};

export function formatBulkValue(
  field: string,
  value: number | boolean | string | null | undefined,
  categoryLabels?: ReadonlyMap<string, string>
): string {
  if (value === null || value === undefined) return '—';
  if (field === 'stock') {
    return value === true || value === 'true' ? 'Con stock' : 'Sin stock';
  }
  if (field === 'price' || field === 'discount') {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? `$${numeric.toLocaleString('es-CL')}` : String(value);
  }
  if (field === 'category') {
    const key = String(value);
    return categoryLabels?.get(key) ?? (key || 'Sin categoría');
  }
  return String(value);
}

export interface BulkChange {
  product_id: string;
  name: string;
  field: string;
  old_value: number | boolean | string;
  new_value: number | boolean | string;
}

export function BulkOpsBar({
  data,
  categories = [],
  bulkAction,
  setBulkAction,
  bulkValue,
  setBulkValue,
  bulkScope,
  setBulkScope,
  bulkPreview,
  canReorder,
  undoCount,
  redoCount,
  selectionCount,
  mobileToolsOpen = false,
  onPreview,
  onApply,
  onReorder,
  onUndo,
  onRedo,
}: {
  data: PaginatedResponse<ProductResponse> | null;
  categories?: CategoryRecord[];
  bulkAction: string;
  setBulkAction: (v: string) => void;
  bulkValue: string;
  setBulkValue: (v: string) => void;
  bulkScope: 'page' | 'all' | 'selection';
  setBulkScope: (v: 'page' | 'all' | 'selection') => void;
  bulkPreview: BulkChange[] | null;
  canReorder: boolean;
  undoCount: number;
  redoCount: number;
  selectionCount: number;
  mobileToolsOpen?: boolean;
  onPreview: () => void;
  onApply: () => void;
  onReorder: () => void;
  onUndo: () => void;
  onRedo: () => void;
}): React.ReactElement {
  const categoryLabels = new Map(
    categories.map((c) => [c.key, c.display_name?.default ?? c.key] as const)
  );

  return (
    <>
      <div
        className={`cm-bulk-bar${selectionCount > 0 ? ' cm-bulk-bar--has-selection' : ''}`}
        data-mobile-open={mobileToolsOpen ? 'true' : 'false'}
      >
        <span className="cm-field__hint" style={{ fontWeight: 600 }}>
          Edición masiva:
        </span>
        {selectionCount > 0 && <Badge tone="brand">{selectionCount} seleccionados</Badge>}

        <select
          value={bulkAction}
          onChange={(e) => {
            setBulkAction(e.target.value);
            if (e.target.value === 'set_stock') setBulkValue('true');
            else if (e.target.value === 'set_category') setBulkValue(categories[0]?.key ?? '');
            else setBulkValue('10');
          }}
          aria-label="Acción masiva"
          style={{ minHeight: '28px' }}
        >
          <option value="set_discount_percent">{BULK_ACTION_LABEL.set_discount_percent}</option>
          <option value="set_discount_fixed">{BULK_ACTION_LABEL.set_discount_fixed}</option>
          <option value="set_price_delta_percent">
            {BULK_ACTION_LABEL.set_price_delta_percent}
          </option>
          <option value="set_stock">{BULK_ACTION_LABEL.set_stock}</option>
          <option value="set_category">{BULK_ACTION_LABEL.set_category}</option>
        </select>

        {bulkAction === 'set_stock' ? (
          <select
            value={bulkValue}
            onChange={(e) => setBulkValue(e.target.value)}
            aria-label="Valor de stock"
            style={{ minHeight: '28px' }}
          >
            <option value="true">Con stock</option>
            <option value="false">Sin stock</option>
          </select>
        ) : bulkAction === 'set_category' && categories.length > 0 ? (
          <select
            value={bulkValue}
            onChange={(e) => setBulkValue(e.target.value)}
            aria-label="Categoría destino"
            style={{ minHeight: '28px' }}
          >
            <option value="">Elegir categoría…</option>
            {categories.map((c) => (
              <option key={c.key} value={c.key}>
                {c.display_name?.default ?? c.key}
              </option>
            ))}
          </select>
        ) : (
          <input
            type={bulkAction === 'set_category' ? 'text' : 'number'}
            value={bulkValue}
            onChange={(e) => setBulkValue(e.target.value)}
            placeholder={bulkAction === 'set_category' ? 'categoría' : 'valor'}
            style={{ width: '98px', minHeight: '28px' }}
          />
        )}

        {data && (data.total > data.items.length || selectionCount > 0) && (
          <label className="cm-filter-field">
            <span>Ámbito:</span>
            <select
              value={bulkScope}
              onChange={(e) => setBulkScope(e.target.value as 'page' | 'all' | 'selection')}
              aria-label="Ámbito de la operación masiva"
              style={{ minHeight: '28px' }}
            >
              <option value="page">Página ({data.items.length})</option>
              <option value="all">Todos los que coinciden ({data.total})</option>
              <option value="selection">Selección ({selectionCount})</option>
            </select>
          </label>
        )}

        <button type="button" className="btn--sm" onClick={() => void onPreview()}>
          Vista previa
        </button>
        <button
          type="button"
          className={`btn--sm${selectionCount > 0 || (bulkPreview && bulkPreview.length > 0) ? ' btn--primary' : ''}`}
          onClick={() => void onApply()}
        >
          Aplicar
        </button>

        <div className="cm-filter-actions">
          {undoCount > 0 && (
            <button
              type="button"
              className="btn--sm"
              onClick={() => void onUndo()}
              title="Deshacer última operación masiva"
              aria-label={`↩ Deshacer (${undoCount})`}
            >
              <Icon name="undo" size={13} />
              <span>Deshacer ({undoCount})</span>
            </button>
          )}
          {redoCount > 0 && (
            <button
              type="button"
              className="btn--sm"
              onClick={() => void onRedo()}
              title="Rehacer la operación deshecha"
              aria-label={`↪ Rehacer (${redoCount})`}
            >
              <Icon name="redo" size={13} />
              <span>Rehacer ({redoCount})</span>
            </button>
          )}
          <button
            type="button"
            className="btn--sm"
            onClick={() => void onReorder()}
            disabled={!canReorder}
            aria-label="⇅ Reordenar"
            title={
              canReorder
                ? 'Reordenar por orden actual'
                : 'Reorder requiere catálogo completo sin filtros y orden por defecto'
            }
          >
            <Icon name="arrows-up-down" size={13} />
            <span>Reordenar</span>
          </button>
        </div>
      </div>

      {bulkPreview && bulkPreview.length > 0 && (
        <div className="cm-bulk-preview">
          <strong>Cambios ({bulkPreview.length}):</strong>
          <table className="cm-table" style={{ marginTop: '0.45rem' }}>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Campo</th>
                <th>Actual</th>
                <th>Nuevo</th>
              </tr>
            </thead>
            <tbody>
              {bulkPreview.map((c, i) => (
                <tr key={`${c.product_id}-${i}`}>
                  <td>{c.name}</td>
                  <td>{BULK_FIELD_LABEL[c.field] ?? c.field}</td>
                  <td>{formatBulkValue(c.field, c.old_value, categoryLabels)}</td>
                  <td style={{ fontWeight: 700 }}>
                    {formatBulkValue(c.field, c.new_value, categoryLabels)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
