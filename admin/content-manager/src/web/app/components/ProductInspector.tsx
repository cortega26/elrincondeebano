// Plan 094 + 297: slide-over product detail inspector drawer.
import type { ProductResponse } from '../../api/client.ts';
import { ProductImage } from './ProductImage.tsx';
import { Drawer } from '../ui/Drawer.tsx';
import { Badge } from '../ui/Badge.tsx';

export function ProductInspector({
  selected,
  categoryLabel,
  onEdit,
  onClose,
}: {
  selected: ProductResponse | null;
  categoryLabel?: string;
  onEdit: (p: ProductResponse) => void;
  onClose: () => void;
}): React.ReactElement | null {
  if (!selected) return null;

  return (
    <Drawer
      open={Boolean(selected)}
      title={selected.name}
      subtitle={
        selected.category ? `Categoría: ${categoryLabel ?? selected.category}` : 'Sin categoría'
      }
      onClose={onClose}
      width="md"
      headerActions={
        <button type="button" className="btn--primary btn--sm" onClick={() => onEdit(selected)}>
          Editar
        </button>
      }
    >
      <aside aria-label={`Detalle: ${selected.name}`} className="cm-form">
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          <Badge tone={selected.stock ? 'success' : 'danger'}>
            {selected.stock ? 'Disponible' : 'Agotado'}
          </Badge>
          {selected.discount > 0 && (
            <Badge tone="brand">-{selected.discount_percentage}% oferta</Badge>
          )}
          {selected.is_archived && <Badge tone="warning">Archivado</Badge>}
        </div>

        {selected.image_path ? (
          <div
            style={{
              background: 'var(--color-surface-subtle)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius)',
              padding: '0.75rem',
              textAlign: 'center',
            }}
          >
            <ProductImage
              mediaPath={selected.image_avif_path || selected.image_path}
              alt={selected.name}
              style={{
                width: '100%',
                maxHeight: '220px',
                borderRadius: 'var(--radius-sm)',
              }}
            />
          </div>
        ) : (
          <div
            style={{
              background: 'var(--color-surface-subtle)',
              border: '1px dashed var(--color-border-strong)',
              borderRadius: 'var(--radius)',
              padding: '1rem',
              textAlign: 'center',
            }}
          >
            <p className="cm-field__hint">Este producto todavía no tiene imagen asignada.</p>
          </div>
        )}

        <div className="cm-price-preview">
          <div>
            <div className="cm-field__hint">Precio final en tienda</div>
            <div className="cm-price-preview__numbers">
              <span className="cm-price-preview__final">
                $
                {(
                  selected.discounted_price ??
                  Math.max(0, selected.price - (selected.discount ?? 0))
                ).toLocaleString('es-CL')}
              </span>
              {selected.discount > 0 && (
                <span className="cm-price-strike">${selected.price.toLocaleString('es-CL')}</span>
              )}
            </div>
          </div>
          {selected.discount > 0 && (
            <Badge tone="success">
              Ahorro ${selected.discount.toLocaleString('es-CL')} ({selected.discount_percentage}%)
            </Badge>
          )}
        </div>

        <dl className="cm-inspector-dl">
          <dt>Descripción</dt>
          <dd>{selected.description || '—'}</dd>
          <dt>Precio base</dt>
          <dd>${selected.price.toLocaleString('es-CL')}</dd>
          <dt>Descuento</dt>
          <dd>
            ${selected.discount.toLocaleString('es-CL')} ({selected.discount_percentage}%)
          </dd>
          <dt>Stock</dt>
          <dd>{selected.stock ? 'Disponible' : 'Agotado'}</dd>
          <dt>Categoría</dt>
          <dd>{selected.category ? (categoryLabel ?? selected.category) : '—'}</dd>
          <dt>ID</dt>
          <dd>
            <code>{selected.id}</code>
          </dd>
          <dt>Imagen</dt>
          <dd>{selected.image_path ? <code>{selected.image_path}</code> : '—'}</dd>
          <dt>AVIF</dt>
          <dd>{selected.image_avif_path ? <code>{selected.image_avif_path}</code> : '—'}</dd>
          <dt>Orden / Rev</dt>
          <dd>
            #{selected.order} · rev {selected.rev}
          </dd>
        </dl>

        <div className="cm-form-footer">
          <button type="button" onClick={onClose}>
            Cerrar
          </button>
          <button type="button" className="btn--primary" onClick={() => onEdit(selected)}>
            Editar
          </button>
        </div>
      </aside>
    </Drawer>
  );
}
