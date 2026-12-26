/* eslint-disable max-lines-per-function, complexity, sonarjs/cognitive-complexity, sonarjs/no-duplicate-string -- plan 154+297 drawer product form with zod validation, live pricing and direct media upload */
import { useState, useEffect } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import type { ProductResponse } from '../../api/client.ts';
import type { CategoryRecord } from '../../../shared/schemas/category.ts';
import { ProductImage } from './ProductImage.tsx';
import { ProductImageUploader } from './ProductImageUploader.tsx';
import { productSchema } from '../../../shared/schemas/product.ts';
import { Drawer } from '../ui/Drawer.tsx';
import { Badge } from '../ui/Badge.tsx';
import { effectivePrice } from '../pricing.ts';

const client = new ContentManagerClient();

const PRODUCT_FIELD_LABEL: Record<string, string> = {
  name: 'Nombre',
  description: 'Descripción',
  price: 'Precio',
  discount: 'Descuento',
  stock: 'Stock',
  category: 'Categoría',
  image_path: 'Imagen',
  image_avif_path: 'Imagen AVIF',
  order: 'Orden',
  form: 'Formulario',
};

function translateProductIssue(message: string): string {
  if (message.startsWith('Discount (') && message.includes('cannot exceed price')) {
    return 'El descuento no puede superar el precio.';
  }
  if (message.startsWith('Price (') && message.includes('cannot be lower than discount')) {
    return 'El precio no puede ser menor que el descuento.';
  }
  if (message === 'image_avif_path is required for raster product images') {
    return 'Esta imagen requiere también una versión AVIF.';
  }
  return message;
}

function translateSubmitError(message: string): string {
  if (message.startsWith('Stale revision')) {
    return 'Otro cambio modificó este producto. Cierra y vuelve a abrirlo para usar la versión más reciente.';
  }
  return translateProductIssue(message);
}

export function computeLivePricing(
  priceInput: string,
  discountInput: string
): {
  price: number;
  discount: number;
  finalPrice: number;
  discountPercent: number;
  valid: boolean;
} {
  const price = Math.max(0, Math.round(Number(priceInput) || 0));
  const discount = Math.max(0, Math.round(Number(discountInput) || 0));
  const finalPrice = effectivePrice({ price, discount });
  const discountPercent = price > 0 && discount > 0 ? Math.round((discount / price) * 100) : 0;
  return {
    price,
    discount,
    finalPrice,
    discountPercent,
    valid: price > 0 && discount < price,
  };
}

export function ProductForm({
  product,
  onSave,
  onCancel,
}: {
  product?: ProductResponse;
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}): React.ReactElement {
  const [name, setName] = useState(product?.name ?? '');
  const [price, setPrice] = useState(String(product?.price ?? ''));
  const [description, setDescription] = useState(product?.description ?? '');
  const [stock, setStock] = useState(product?.stock ?? true);
  const [category, setCategory] = useState(product?.category ?? '');
  const [discount, setDiscount] = useState(String(product?.discount ?? '0'));
  const [discountMode, setDiscountMode] = useState<'clp' | 'percent'>('clp');
  const [percentDraft, setPercentDraft] = useState(() =>
    product && product.price > 0 && product.discount > 0
      ? String(Math.round((product.discount / product.price) * 100))
      : '0'
  );
  const [imagePath, setImagePath] = useState(product?.image_path ?? '');
  const [imageAvifPath, setImageAvifPath] = useState(product?.image_avif_path ?? '');
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<
    Array<{ path: string; name: string; status: string; productName?: string }>
  >([]);
  const [imageSearch, setImageSearch] = useState('');
  const [showImagePicker, setShowImagePicker] = useState(false);

  const pricing = computeLivePricing(price, discount);

  useEffect(() => {
    client
      .getCategories()
      .then((res) => {
        setCategories(res.categories);
        if (!product && res.categories.length > 0) {
          setCategory((current) => current || res.categories[0].key);
        }
      })
      .catch(() => {});
  }, [product]);

  useEffect(() => {
    if (!showImagePicker) return;
    client
      .getMedia()
      .then((d) =>
        setMediaItems(
          (d.items as Array<{ path: string; name: string; status: string; productName?: string }>)
            .filter((item) => item.status === 'active' || item.status === 'orphan')
            .sort((a, b) => a.name.localeCompare(b.name, 'es-CL'))
        )
      )
      .catch(() => {});
  }, [showImagePicker]);

  function handlePercentChange(rawPercent: string): void {
    setPercentDraft(rawPercent);
    const pct = Math.max(0, Math.min(99, Number(rawPercent) || 0));
    const basePrice = Number(price) || 0;
    const computedClp = basePrice > 0 ? Math.round((basePrice * pct) / 100) : 0;
    setDiscount(String(computedClp));
    if (fieldErrors.discount || fieldErrors.price) {
      setFieldErrors((prev) => ({ ...prev, discount: '', price: '' }));
    }
  }

  function handlePriceChange(nextPrice: string): void {
    setPrice(nextPrice);
    if (discountMode === 'percent') {
      const pct = Math.max(0, Math.min(99, Number(percentDraft) || 0));
      const base = Number(nextPrice) || 0;
      setDiscount(String(base > 0 ? Math.round((base * pct) / 100) : 0));
    }
    if (fieldErrors.price || fieldErrors.discount) {
      setFieldErrors((prev) => ({ ...prev, price: '', discount: '' }));
    }
  }

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setFieldErrors({});
    setSubmitError(null);
    setNotice(null);
    const priceNum = Number(price);
    const discountNum = Number(discount);
    // Validate only the editable fields: legacy products can carry fields that
    // the read schema tolerates but the strict write schema rejects (e.g. a
    // null SKU), and those are never part of this form's payload.
    const probe = {
      order: product?.order ?? 0,
      is_archived: product?.is_archived ?? false,
      rev: product?.rev ?? 0,
      field_last_modified: product?.field_last_modified ?? {},
      name,
      description,
      price: priceNum,
      discount: discountNum,
      stock,
      category,
      image_path: imagePath,
      image_avif_path: imageAvifPath,
    };
    const parsed = productSchema.safeParse(probe);
    if (!parsed.success) {
      const mapped: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? 'form');
        if (!mapped[field]) mapped[field] = translateProductIssue(issue.message);
      }
      setFieldErrors(mapped);
      return;
    }
    const changes: Record<string, unknown> = {};
    if (!product) {
      changes.name = name;
      changes.price = priceNum;
      changes.description = description;
      changes.stock = stock;
      changes.category = category;
      changes.discount = discountNum;
      if (imagePath) changes.image_path = imagePath;
      if (imageAvifPath) changes.image_avif_path = imageAvifPath;
    } else {
      if (name !== product.name) changes.name = name;
      if (priceNum !== product.price) changes.price = priceNum;
      if (description !== product.description) changes.description = description;
      if (stock !== product.stock) changes.stock = stock;
      if (category !== product.category) changes.category = category;
      if (discountNum !== product.discount) changes.discount = discountNum;
      if (imagePath !== (product.image_path ?? '')) changes.image_path = imagePath;
      if (imageAvifPath !== (product.image_avif_path ?? ''))
        changes.image_avif_path = imageAvifPath;
      if (Object.keys(changes).length === 0) {
        setNotice('No hay cambios para guardar.');
        return;
      }
    }
    setSaving(true);
    try {
      await onSave(changes);
    } catch (err) {
      const message = (err as Error).message || 'No se pudo guardar el producto.';
      setSubmitError(translateSubmitError(message));
    } finally {
      setSaving(false);
    }
  }

  const categoryKnown = categories.some((c) => c.key === category);
  const filteredImages = imageSearch
    ? mediaItems.filter((i) => i.name.toLowerCase().includes(imageSearch.toLowerCase()))
    : mediaItems;

  return (
    <Drawer
      open
      title={product ? `Editar: ${product.name}` : 'Nuevo producto'}
      subtitle={
        product ? `ID: ${product.id} · rev ${product.rev}` : 'Se guardará en data/product_data.json'
      }
      onClose={onCancel}
      width="lg"
    >
      <form
        className="cm-form"
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
      >
        <div className="cm-form-grid">
          <label className="cm-field cm-field--full">
            <span className="cm-field__label">Nombre *</span>
            <input
              required
              value={name}
              placeholder="Ej. Aceite de Oliva Extra Virgen 500 ml"
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
              }}
            />
            {fieldErrors.name && <span className="cm-field__error">{fieldErrors.name}</span>}
          </label>

          <label className="cm-field">
            <span className="cm-field__label">Categoría *</span>
            {categories.length > 0 ? (
              <select
                required
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  if (fieldErrors.category) setFieldErrors((prev) => ({ ...prev, category: '' }));
                }}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.key}>
                    {c.display_name?.default ?? c.key}
                  </option>
                ))}
                {category && !categoryKnown && (
                  <option value={category}>{category} (categoría actual)</option>
                )}
                {!category && <option value="">Selecciona una categoría…</option>}
              </select>
            ) : (
              <input
                required
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  if (fieldErrors.category) setFieldErrors((prev) => ({ ...prev, category: '' }));
                }}
              />
            )}
            {fieldErrors.category && (
              <span className="cm-field__error">{fieldErrors.category}</span>
            )}
          </label>

          <label className="cm-field" style={{ justifyContent: 'flex-end' }}>
            <span className="cm-field__label">Disponibilidad</span>
            <span className="cm-filter-check" style={{ justifyContent: 'flex-start' }}>
              <input type="checkbox" checked={stock} onChange={(e) => setStock(e.target.checked)} />
              Stock disponible
            </span>
          </label>

          <label className="cm-field">
            <span className="cm-field__label">Precio *</span>
            <input
              required
              type="number"
              min="1"
              value={price}
              placeholder="0"
              onChange={(e) => handlePriceChange(e.target.value)}
            />
            {fieldErrors.price && <span className="cm-field__error">{fieldErrors.price}</span>}
          </label>

          <div className="cm-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <label htmlFor="product-discount-input" className="cm-field__label">
                Descuento ({discountMode === 'clp' ? '$ CLP' : '%'})
              </label>
              <div className="cm-discount-mode" role="group" aria-label="Unidad de descuento">
                <button
                  type="button"
                  aria-pressed={discountMode === 'clp'}
                  onClick={() => setDiscountMode('clp')}
                >
                  $
                </button>
                <button
                  type="button"
                  aria-pressed={discountMode === 'percent'}
                  onClick={() => {
                    setPercentDraft(String(pricing.discountPercent));
                    setDiscountMode('percent');
                  }}
                >
                  %
                </button>
              </div>
            </div>
            {discountMode === 'clp' ? (
              <input
                id="product-discount-input"
                type="number"
                min="0"
                value={discount}
                onChange={(e) => {
                  setDiscount(e.target.value);
                  if (fieldErrors.discount || fieldErrors.price)
                    setFieldErrors((prev) => ({ ...prev, discount: '', price: '' }));
                }}
              />
            ) : (
              <input
                id="product-discount-input"
                type="number"
                min="0"
                max="99"
                value={percentDraft}
                onChange={(e) => handlePercentChange(e.target.value)}
              />
            )}
            {fieldErrors.discount && (
              <span className="cm-field__error">{fieldErrors.discount}</span>
            )}
          </div>

          <div className="cm-field cm-field--full">
            <div className="cm-price-preview" aria-label="Vista previa de precio">
              <div>
                <div className="cm-field__hint">Precio final visible en vitrina</div>
                <div className="cm-price-preview__numbers">
                  <span className="cm-price-preview__final">
                    ${pricing.finalPrice.toLocaleString('es-CL')}
                  </span>
                  {pricing.discount > 0 && (
                    <span className="cm-price-strike">
                      ${pricing.price.toLocaleString('es-CL')}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {pricing.discount > 0 && (
                  <Badge tone="success">
                    -{pricing.discountPercent}% (${pricing.discount.toLocaleString('es-CL')})
                  </Badge>
                )}
                <Badge tone={stock ? 'brand' : 'danger'}>{stock ? 'En stock' : 'Agotado'}</Badge>
              </div>
            </div>
          </div>

          <label className="cm-field cm-field--full">
            <span className="cm-field__label">Descripción</span>
            <textarea
              value={description}
              rows={2}
              placeholder="Formato, peso, marca o detalle útil para el cliente…"
              onChange={(e) => {
                setDescription(e.target.value);
                if (fieldErrors.description)
                  setFieldErrors((prev) => ({ ...prev, description: '' }));
              }}
            />
            {fieldErrors.description && (
              <span className="cm-field__error">{fieldErrors.description}</span>
            )}
          </label>
        </div>

        <section className="cm-drawer-section" aria-label="Imagen del producto">
          <div className="cm-card__header" style={{ marginBottom: 0 }}>
            <h3>Imagen del producto</h3>
            <button type="button" className="btn--sm" onClick={() => setShowImagePicker((v) => !v)}>
              {showImagePicker ? 'Ocultar biblioteca' : 'Elegir de biblioteca'}
            </button>
          </div>

          {(imagePath || imageAvifPath) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.85rem',
                marginBottom: '0.75rem',
              }}
            >
              <ProductImage
                mediaPath={imageAvifPath || imagePath}
                alt="Previsualización"
                style={{
                  width: '88px',
                  height: '88px',
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--color-border)',
                  flexShrink: 0,
                }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                {imagePath && (
                  <div className="cm-field__label" style={{ overflowWrap: 'anywhere' }}>
                    <code>{imagePath}</code>
                  </div>
                )}
                {imageAvifPath && (
                  <div className="cm-field__hint" style={{ marginTop: '0.2rem' }}>
                    AVIF: <code>{imageAvifPath}</code>
                  </div>
                )}
              </div>
            </div>
          )}

          <ProductImageUploader
            productName={name}
            category={category}
            onUploaded={({ imagePath: nextPath, imageAvifPath: nextAvif }) => {
              if (nextPath) setImagePath(nextPath);
              if (nextAvif) setImageAvifPath(nextAvif);
              setFieldErrors((prev) => ({ ...prev, image_path: '', image_avif_path: '' }));
            }}
          />

          {showImagePicker && (
            <div
              style={{
                marginTop: '0.75rem',
                borderTop: '1px solid var(--color-border)',
                paddingTop: '0.75rem',
              }}
            >
              <input
                type="search"
                value={imageSearch}
                onChange={(e) => setImageSearch(e.target.value)}
                placeholder="Buscar imagen en biblioteca…"
                style={{ width: '100%', marginBottom: '0.6rem' }}
              />
              <div
                className="cm-media-picker-grid"
                style={{ maxHeight: '220px', overflowY: 'auto' }}
              >
                {filteredImages.map((item) => {
                  const fullPath = `assets/images/${item.path}`;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      className={`cm-media-picker-tile${imagePath === fullPath ? ' is-selected' : ''}`}
                      onClick={() => setImagePath(fullPath)}
                      title={item.path}
                    >
                      <img
                        src={`/${fullPath}`}
                        alt={item.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        loading="lazy"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              {filteredImages.length === 0 && (
                <p className="cm-field__hint" style={{ marginTop: '0.4rem' }}>
                  No se encontraron imágenes{imageSearch ? ` para "${imageSearch}"` : ''}.
                </p>
              )}
            </div>
          )}

          <details
            style={{ marginTop: '0.75rem' }}
            open={Boolean(fieldErrors.image_path || fieldErrors.image_avif_path) || undefined}
          >
            <summary className="cm-field__hint" style={{ cursor: 'pointer', fontWeight: 600 }}>
              Rutas de imagen manuales (avanzado)
            </summary>
            <p className="cm-field__hint" style={{ marginTop: '0.4rem' }}>
              Rutas relativas dentro del repositorio (<code>assets/images/…</code>). Para archivos
              de tu computador, arrástralos en el recuadro superior.
            </p>
            <div className="cm-form-grid" style={{ marginTop: '0.5rem' }}>
              <label className="cm-field cm-field--full">
                <span className="cm-field__label">Imagen</span>
                <input
                  type="text"
                  value={imagePath}
                  onChange={(e) => {
                    setImagePath(e.target.value);
                    if (fieldErrors.image_path)
                      setFieldErrors((prev) => ({ ...prev, image_path: '' }));
                  }}
                  placeholder="assets/images/…"
                />
                {fieldErrors.image_path && (
                  <span className="cm-field__error">{fieldErrors.image_path}</span>
                )}
              </label>
              <label className="cm-field cm-field--full">
                <span className="cm-field__label">Imagen AVIF</span>
                <input
                  type="text"
                  value={imageAvifPath}
                  onChange={(e) => {
                    setImageAvifPath(e.target.value);
                    if (fieldErrors.image_avif_path)
                      setFieldErrors((prev) => ({ ...prev, image_avif_path: '' }));
                  }}
                  placeholder="assets/images/… (avif)"
                />
                {fieldErrors.image_avif_path && (
                  <span className="cm-field__error">{fieldErrors.image_avif_path}</span>
                )}
              </label>
            </div>
          </details>
        </section>

        {Object.keys(fieldErrors).some((k) => fieldErrors[k]) && (
          <div role="alert" className="cm-feedback cm-feedback--error">
            <div>
              {Object.entries(fieldErrors)
                .filter(([, msg]) => msg)
                .map(([field, msg]) => (
                  <div key={field}>
                    <strong>{PRODUCT_FIELD_LABEL[field] ?? field}:</strong> {msg}
                  </div>
                ))}
            </div>
          </div>
        )}

        {submitError && (
          <div role="alert" className="cm-feedback cm-feedback--error">
            <span className="cm-feedback__content">
              <span>{submitError}</span>
            </span>
          </div>
        )}
        {notice && (
          <p role="status" className="cm-field__hint">
            {notice}
          </p>
        )}

        <div className="cm-form-footer">
          <button type="button" onClick={onCancel} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" className="btn--primary" disabled={saving}>
            {saving ? 'Guardando…' : product ? 'Guardar cambios' : 'Crear producto'}
          </button>
        </div>
      </form>
    </Drawer>
  );
}
