import type { CategoryRecord } from '../../../shared/schemas/category.ts';
import { ContentManagerClient } from '../../api/client.ts';
import { Badge } from '../ui/Badge.tsx';
import { Icon } from '../ui/Icon.tsx';

const client = new ContentManagerClient();

export function FilterBar({
  q,
  category,
  archived,
  outOfStock,
  minPrice,
  maxPrice,
  discountedOnly,
  minDiscount,
  maxDiscount,
  categories,
  activeFilterCount,
  setFilterParam,
  clearFilters,
  onExport,
  setFeedback,
  viewMode,
  setViewMode,
  mobileToolsOpen = false,
  onToggleMobileTools,
}: {
  q: string;
  category: string;
  archived: string;
  outOfStock: string;
  minPrice: string;
  maxPrice: string;
  discountedOnly: string;
  minDiscount: string;
  maxDiscount: string;
  categories: CategoryRecord[];
  activeFilterCount: number;
  setFilterParam: (key: string, value: string) => void;
  clearFilters: () => void;
  onExport: (kind: 'json' | 'csv') => void;
  setFeedback: (v: string | null) => void;
  viewMode: 'table' | 'gallery';
  setViewMode: (mode: 'table' | 'gallery') => void;
  mobileToolsOpen?: boolean;
  onToggleMobileTools?: () => void;
}): React.ReactElement {
  return (
    <nav
      aria-label="Filtros"
      className="cm-filter-bar"
      data-mobile-open={mobileToolsOpen ? 'true' : 'false'}
    >
      <div className="cm-filter-row">
        <label className="cm-filter-field cm-filter-field--search">
          <span className="cm-sr-only">Buscar:</span>
          <input
            type="search"
            id="product-search"
            value={q}
            onChange={(e) => setFilterParam('q', e.target.value)}
            placeholder="Nombre, descripción…"
          />
        </label>

        {onToggleMobileTools && (
          <button
            type="button"
            className="btn--sm cm-mobile-tools-toggle"
            onClick={onToggleMobileTools}
            aria-expanded={mobileToolsOpen}
          >
            <Icon name="sliders" size={14} />
            <span>Filtros</span>
            {activeFilterCount > 0 && <Badge tone="brand">{activeFilterCount}</Badge>}
          </button>
        )}

        <label className="cm-filter-field cm-mobile-collapsible">
          <span>Categoría:</span>
          <select
            value={category}
            onChange={(e) => setFilterParam('category', e.target.value)}
            style={{ minWidth: '148px' }}
          >
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.key} value={c.key}>
                {c.display_name?.default ?? c.key}
              </option>
            ))}
          </select>
        </label>

        <label className="cm-filter-field cm-mobile-collapsible">
          <span>Stock:</span>
          <select
            value={outOfStock}
            onChange={(e) => setFilterParam('out_of_stock', e.target.value)}
            aria-label="Filtrar por stock"
          >
            <option value="">Todos</option>
            <option value="false">En stock</option>
            <option value="true">Sin stock</option>
          </select>
        </label>

        <label className="cm-filter-field cm-mobile-collapsible">
          <select
            value={archived}
            onChange={(e) => setFilterParam('archived', e.target.value)}
            aria-label="Estado de archivo"
          >
            <option value="">Todos</option>
            <option value="false">Activos</option>
            <option value="true">Archivados</option>
          </select>
        </label>

        <label className="cm-filter-check cm-mobile-collapsible">
          <input
            type="checkbox"
            checked={discountedOnly === 'true'}
            onChange={(e) => setFilterParam('discounted_only', e.target.checked ? 'true' : '')}
          />
          Solo descuento
        </label>

        <div className="cm-filter-actions cm-mobile-collapsible">
          <div className="cm-view-toggle" role="group" aria-label="Modo de vista">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
            >
              <Icon name="table" size={14} />
              <span>Tabla</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              aria-pressed={viewMode === 'gallery'}
            >
              <Icon name="grid" size={14} />
              <span>Galería</span>
            </button>
          </div>
        </div>
      </div>

      <div className="cm-filter-row cm-filter-row--secondary">
        <label className="cm-filter-field">
          <span>Precio min:</span>
          <input
            type="number"
            min="0"
            value={minPrice}
            onChange={(e) => setFilterParam('min_price', e.target.value)}
            placeholder="0"
            style={{ width: '88px', minHeight: '28px' }}
          />
        </label>
        <label className="cm-filter-field">
          <span>Precio max:</span>
          <input
            type="number"
            min="0"
            value={maxPrice}
            onChange={(e) => setFilterParam('max_price', e.target.value)}
            placeholder="Sin tope"
            style={{ width: '88px', minHeight: '28px' }}
          />
        </label>
        <label className="cm-filter-field">
          <span>Dto. mín %:</span>
          <input
            type="number"
            min="0"
            max="100"
            value={minDiscount}
            onChange={(e) => setFilterParam('min_discount', e.target.value)}
            placeholder="0"
            style={{ width: '72px', minHeight: '28px' }}
          />
        </label>
        <label className="cm-filter-field">
          <span>Dto. máx %:</span>
          <input
            type="number"
            min="0"
            max="100"
            value={maxDiscount}
            onChange={(e) => setFilterParam('max_discount', e.target.value)}
            placeholder="100"
            style={{ width: '72px', minHeight: '28px' }}
          />
        </label>

        {activeFilterCount > 0 && (
          <Badge tone="brand">
            Filtros activos: {activeFilterCount}
            <button
              type="button"
              className="btn--ghost btn--sm"
              onClick={clearFilters}
              style={{ marginLeft: '0.2rem', minHeight: '18px', padding: '0 0.3rem' }}
            >
              Limpiar
            </button>
          </Badge>
        )}

        <div className="cm-filter-actions">
          <button
            type="button"
            className="btn--sm btn--ghost"
            onClick={() => {
              client
                .getProducts()
                .then((d) => setFeedback(`Sanity check: ${d.total} productos, sin errores`))
                .catch(() => setFeedback('Error al validar'));
            }}
          >
            <Icon name="check" size={13} />
            <span>Validar</span>
          </button>
          <button
            type="button"
            className="btn--sm btn--ghost"
            onClick={() => void onExport('json')}
            title="Exportar catálogo completo en JSON"
            aria-label="⬇ JSON"
          >
            <Icon name="download" size={13} />
            <span>JSON</span>
          </button>
          <button
            type="button"
            className="btn--sm btn--ghost"
            onClick={() => void onExport('csv')}
            title="Exportar productos filtrados en CSV"
            aria-label="⬇ CSV"
          >
            <Icon name="download" size={13} />
            <span>CSV</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
