import { useRef, useState } from 'react';
import type { PaginatedResponse, ProductResponse } from '../../api/client.ts';
import { ProductImage } from './ProductImage.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Icon } from '../ui/Icon.tsx';

function InlineNumberCell({
  value,
  onSave,
  display,
  label,
  min,
}: {
  value: number;
  onSave: (value: number) => Promise<void>;
  display: string;
  label: string;
  min: number;
}): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const cancelledRef = useRef(false);
  const finishedRef = useRef(false);

  function startEditing(): void {
    cancelledRef.current = false;
    finishedRef.current = false;
    setDraft(String(value));
    setEditing(true);
  }

  function commit(): void {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setEditing(false);
    if (cancelledRef.current) {
      cancelledRef.current = false;
      return;
    }
    const trimmed = draft.trim();
    if (trimmed === '') return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min) return;
    if (parsed !== value) {
      void onSave(parsed);
    }
  }

  function cancel(): void {
    cancelledRef.current = true;
    finishedRef.current = true;
    setEditing(false);
  }

  if (!editing) {
    return (
      <button
        type="button"
        className="cm-inline-editable"
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          startEditing();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'F2') {
            e.preventDefault();
            e.stopPropagation();
            startEditing();
          }
        }}
        title="Doble clic o Enter para editar"
        aria-label={`Editar ${label.toLowerCase()}`}
      >
        {display}
      </button>
    );
  }
  return (
    <input
      type="number"
      min={min}
      value={draft}
      autoFocus
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
        }
      }}
      onBlur={commit}
      style={{ width: '92px', textAlign: 'right', minHeight: '28px', padding: '0.15rem 0.35rem' }}
      aria-label="Editar valor"
    />
  );
}

export function ProductList({
  data,
  itemsOverride,
  categoryLabels,
  viewMode,
  sortField,
  sortDir,
  onSort,
  canReorder,
  onDragStart,
  onDragOver,
  onDrop,
  selected,
  selectedIds,
  onToggleSelect,
  onSelectPage,
  onSelect,
  onEdit,
  onDuplicate,
  onArchive,
  onRestore,
  onPurge,
  onInlineSave,
  onClearPreview,
}: {
  data: PaginatedResponse<ProductResponse> | null;
  itemsOverride?: ProductResponse[];
  categoryLabels?: ReadonlyMap<string, string>;
  viewMode: 'table' | 'gallery';
  sortField: string;
  sortDir: 'asc' | 'desc';
  onSort: (field: string) => void;
  canReorder: boolean;
  onDragStart: (e: React.DragEvent<HTMLTableRowElement>, index: number) => void;
  onDragOver: (e: React.DragEvent<HTMLTableRowElement>) => void;
  onDrop: (e: React.DragEvent<HTMLTableRowElement>, index: number) => void;
  selected: ProductResponse | null;
  selectedIds: Set<string>;
  onToggleSelect: (id: string, checked: boolean) => void;
  onSelectPage: (checked: boolean) => void;
  onSelect: (p: ProductResponse | null) => void;
  onEdit: (p: ProductResponse) => void;
  onDuplicate: (p: ProductResponse) => void;
  onArchive: (id: string, rev: number) => void;
  onRestore: (id: string, rev: number) => void;
  onPurge: (id: string, rev: number) => void;
  onInlineSave: (
    id: string,
    rev: number,
    field: 'price' | 'discount' | 'stock',
    value: number | boolean
  ) => Promise<void>;
  onClearPreview: () => void;
}): React.ReactElement {
  const sourceItems = itemsOverride ?? data?.items ?? [];
  const sortedItems = [...sourceItems].sort((a, b) => {
    let cmp: number;
    switch (sortField) {
      case 'name':
        cmp = (a.name ?? '').localeCompare(b.name ?? '', 'es-CL');
        break;
      case 'category':
        cmp = (a.category ?? '').localeCompare(b.category ?? '', 'es-CL');
        break;
      case 'price':
        cmp = a.price - b.price;
        break;
      case 'discount':
        cmp = (a.discount_percentage ?? 0) - (b.discount_percentage ?? 0);
        break;
      case 'order':
      default:
        cmp = a.order - b.order;
        break;
    }
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const sortMark = (field: string): string =>
    sortField === field ? (sortDir === 'asc' ? ' (asc)' : ' (desc)') : '';

  return (
    <>
      {viewMode === 'table' && sortedItems.length > 0 && (
        <div className="cm-table-wrap">
          <table className="cm-table" aria-label="Lista de productos">
            <thead>
              <tr>
                <th scope="col" style={{ width: '2.25rem' }}>
                  <input
                    type="checkbox"
                    aria-label="Seleccionar página"
                    checked={selectedIds.size > 0 && selectedIds.size === sortedItems.length}
                    onChange={(e) => onSelectPage(e.target.checked)}
                  />
                </th>
                <th
                  scope="col"
                  className="is-sortable"
                  aria-sort={
                    sortField === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  <button type="button" className="cm-th-sort" onClick={() => onSort('name')}>
                    Nombre{sortMark('name')}
                  </button>
                </th>
                <th scope="col">Descripción</th>
                <th
                  scope="col"
                  className="is-sortable"
                  aria-sort={
                    sortField === 'category'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button type="button" className="cm-th-sort" onClick={() => onSort('category')}>
                    Categoría{sortMark('category')}
                  </button>
                </th>
                <th
                  scope="col"
                  className="is-sortable is-num"
                  aria-sort={
                    sortField === 'price'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button type="button" className="cm-th-sort" onClick={() => onSort('price')}>
                    Precio{sortMark('price')}
                  </button>
                </th>
                <th
                  scope="col"
                  className="is-sortable is-num"
                  aria-sort={
                    sortField === 'discount'
                      ? sortDir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none'
                  }
                >
                  <button type="button" className="cm-th-sort" onClick={() => onSort('discount')}>
                    Dto.{sortMark('discount')}
                  </button>
                </th>
                <th scope="col" style={{ textAlign: 'center' }}>
                  Stock
                </th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sortedItems.map((product, idx) => {
                const finalPrice =
                  product.discounted_price ?? Math.max(0, product.price - (product.discount ?? 0));
                return (
                  <tr
                    key={product.id ?? product.sku ?? product.name}
                    className={[
                      selected?.id === product.id ? 'is-selected' : '',
                      product.is_archived ? 'is-archived' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      onSelect(product);
                      onClearPreview();
                    }}
                    onDoubleClick={() => {
                      onEdit(product);
                      onSelect(null);
                      onClearPreview();
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter') {
                        onSelect(product);
                        onClearPreview();
                      }
                    }}
                    tabIndex={0}
                    role="row"
                    draggable={canReorder}
                    aria-grabbed="false"
                    onDragStart={(e) => onDragStart(e, idx)}
                    onDragOver={onDragOver}
                    onDrop={(e) => onDrop(e, idx)}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(product.id ?? '')}
                        onChange={(e) => onToggleSelect(product.id ?? '', e.target.checked)}
                        aria-label={`Seleccionar ${product.name}`}
                      />
                    </td>
                    <td>
                      <div className="cm-product-cell">
                        {product.image_path ? (
                          <ProductImage
                            mediaPath={product.image_avif_path || product.image_path}
                            alt=""
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '6px',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <span
                            className="cm-product-thumb cm-product-thumb--empty"
                            title="Sin imagen"
                            aria-hidden="true"
                          >
                            <Icon name="image-off" size={15} />
                          </span>
                        )}
                        <div className="cm-product-name">
                          {product.name}
                          {product.is_archived ? ' (arch.)' : ''}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="cm-product-desc" title={product.description || ''}>
                        {product.description || '—'}
                      </div>
                    </td>
                    <td>
                      {product.category ? (
                        <Badge tone="neutral">
                          {categoryLabels?.get(product.category) ?? product.category}
                        </Badge>
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                    <td className="is-num">
                      <div className="cm-price-stack">
                        <InlineNumberCell
                          value={product.price}
                          display={`$${product.price.toLocaleString('es-CL')}`}
                          label="Precio"
                          min={1}
                          onSave={(v) => onInlineSave(product.id!, product.rev, 'price', v)}
                        />
                        {product.discount > 0 && (
                          <span className="cm-field__hint">
                            Final ${finalPrice.toLocaleString('es-CL')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="is-num">
                      <InlineNumberCell
                        value={product.discount}
                        display={product.discount > 0 ? `${product.discount_percentage}%` : '—'}
                        label="Descuento"
                        min={0}
                        onSave={(v) => onInlineSave(product.id!, product.rev, 'discount', v)}
                      />
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className={`cm-stock-toggle ${
                          product.stock ? 'cm-stock-toggle--in' : 'cm-stock-toggle--out'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onInlineSave(product.id!, product.rev, 'stock', !product.stock);
                        }}
                        title="Clic para cambiar stock"
                        aria-label={`Cambiar stock de ${product.name}`}
                      >
                        <span
                          className={`cm-status-dot ${
                            product.stock ? 'cm-status-dot--success' : 'cm-status-dot--danger'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{product.stock ? 'En stock' : 'Agotado'}</span>
                      </button>
                    </td>
                    <td>
                      <div className="cm-row-actions">
                        <button
                          type="button"
                          className="btn--sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit(product);
                          }}
                          aria-label={`Editar ${product.name}`}
                        >
                          <Icon name="edit" size={13} />
                          <span>Editar</span>
                        </button>
                        {product.is_archived ? (
                          <button
                            type="button"
                            className="btn--sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onRestore(product.id!, product.rev);
                            }}
                            aria-label={`Restaurar ${product.name}`}
                            title="Restaurar"
                          >
                            <Icon name="restore" size={13} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn--sm btn--ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onArchive(product.id!, product.rev);
                            }}
                            aria-label={`Archivar ${product.name}`}
                            title="Archivar"
                          >
                            <Icon name="archive" size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn--sm btn--ghost"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDuplicate(product);
                          }}
                          aria-label={`Duplicar ${product.name}`}
                          title="Duplicar"
                        >
                          <Icon name="copy" size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn--sm btn--ghost"
                          style={{ color: 'var(--color-danger)' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            void onPurge(product.id!, product.rev);
                          }}
                          aria-label={`Eliminar definitivamente ${product.name}`}
                          title="Eliminar definitivamente"
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {viewMode === 'gallery' && sortedItems.length > 0 && (
        <div className="cm-gallery">
          {sortedItems.map((product) => {
            const finalPrice =
              product.discounted_price ?? Math.max(0, product.price - (product.discount ?? 0));
            return (
              <article
                key={product.id ?? product.sku ?? product.name}
                className={`cm-gallery-card${selected?.id === product.id ? ' is-selected' : ''}`}
                onClick={() => {
                  onSelect(product);
                  onClearPreview();
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter') {
                    onSelect(product);
                    onClearPreview();
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`${product.name} — $${product.price}`}
              >
                <div className="cm-gallery-card__media">
                  {product.image_path ? (
                    <ProductImage
                      mediaPath={product.image_avif_path || product.image_path}
                      alt={product.name}
                      style={{ width: '100%', height: '100%' }}
                    />
                  ) : (
                    <span
                      className="cm-field__hint"
                      style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}
                    >
                      <Icon name="image-off" size={16} />
                      Sin imagen
                    </span>
                  )}
                </div>
                <div className="cm-gallery-card__body">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <Badge tone="neutral">
                      {(product.category && categoryLabels?.get(product.category)) ||
                        product.category ||
                        'Sin categoría'}
                    </Badge>
                    {product.discount > 0 && (
                      <Badge tone="success">-{product.discount_percentage}%</Badge>
                    )}
                  </div>
                  <h3 className="cm-product-name">{product.name}</h3>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.45rem' }}>
                    <strong style={{ fontSize: '1.05rem', fontVariantNumeric: 'tabular-nums' }}>
                      ${finalPrice.toLocaleString('es-CL')}
                    </strong>
                    {product.discount > 0 && (
                      <span className="cm-price-strike">
                        ${product.price.toLocaleString('es-CL')}
                      </span>
                    )}
                  </div>
                </div>
                <div className="cm-gallery-card__footer">
                  <Badge tone={product.stock ? 'success' : 'danger'}>
                    <span
                      className={`cm-status-dot ${
                        product.stock ? 'cm-status-dot--success' : 'cm-status-dot--danger'
                      }`}
                    />
                    {product.stock ? 'En stock' : 'Agotado'}
                  </Badge>
                  <button
                    type="button"
                    className="btn--sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(product);
                    }}
                  >
                    Editar
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
