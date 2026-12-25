import { useState, useEffect, useCallback } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import type { CategoryRecord } from '../../../shared/schemas/category.ts';
import { Badge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Modal } from '../ui/Modal.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';

interface ProductRef {
  category: string;
  name: string;
}

interface Bundle {
  id: string;
  title: string;
  description: string;
  items: ProductRef[];
  bundlePrice?: number;
}

interface FeaturedData {
  featuredStaples: ProductRef[];
  primaryCategories: string[];
  secondaryCategories: string[];
}

interface ProductOption {
  id: string;
  name: string;
  category: string;
}

const client = new ContentManagerClient();

// Plan 317: the products API clamps `limit` to 200. Page through the whole
// catalog sequentially until `total`, with a deterministic safety cap so a
// broken `total` can never keep the page loading forever (50 × 200 = 10k).
const PRODUCTS_PAGE_LIMIT = 200;
const MAX_PRODUCT_PAGES = 50;

function newBundle(): Bundle {
  return { id: '', title: '', description: '', items: [] };
}

function categoryVisibleName(category: Pick<CategoryRecord, 'key' | 'display_name'>): string {
  return category.display_name?.default?.trim() || category.key;
}

function normalizeCategoryKey(value: string): string {
  return value.trim().toLowerCase();
}

function categoryMatches(a: string, b: string): boolean {
  return normalizeCategoryKey(a) === normalizeCategoryKey(b);
}

function categoryLabel(categories: CategoryRecord[], rawKey: string): string {
  const match = categories.find((c) => categoryMatches(c.key, rawKey));
  return match ? categoryVisibleName(match) : rawKey;
}

async function fetchAllProducts(): Promise<ProductOption[]> {
  const collected: ProductOption[] = [];
  for (let page = 1; page <= MAX_PRODUCT_PAGES; page += 1) {
    const data = await client.getProducts({ page, limit: PRODUCTS_PAGE_LIMIT });
    const items = data.items ?? [];
    items.forEach((p, index) => {
      collected.push({
        id: p.id ?? `page-${page}-${index}`,
        name: p.name,
        category: p.category,
      });
    });
    const total = typeof data.total === 'number' ? data.total : collected.length;
    if (items.length === 0 || collected.length >= total) break;
  }
  return collected;
}

export function BundlesPage(): React.ReactElement {
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [featured, setFeatured] = useState<FeaturedData>({
    featuredStaples: [],
    primaryCategories: [],
    secondaryCategories: [],
  });
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [search, setSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('');
  const [pickerFor, setPickerFor] = useState<{ bundleIndex: number } | 'featured' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [bundlesDirty, setBundlesDirty] = useState(false);
  const [featuredDirty, setFeaturedDirty] = useState(false);
  const [savingBundles, setSavingBundles] = useState(false);
  const [savingFeatured, setSavingFeatured] = useState(false);
  const [deleteBundleIndex, setDeleteBundleIndex] = useState<number | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      // Plan 115: all reads go through the typed client.
      // Plan 317: products are paginated inside fetchAllProducts.
      const [bundlesData, featuredData, categoriesData, productOptions] = await Promise.all([
        client.getBundles(),
        client.getFeatured(),
        client.getCategories(),
        fetchAllProducts(),
      ]);
      setBundles(bundlesData.bundles);
      setFeatured(featuredData);
      setCategories(categoriesData.categories);
      setProducts(productOptions);
      setBundlesDirty(false);
      setFeaturedDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveBundles = async (): Promise<void> => {
    setError(null);
    setFeedback(null);
    setSavingBundles(true);
    try {
      await client.updateBundles(bundles as never);
      setFeedback('Bundles guardados ✓');
      setBundlesDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingBundles(false);
    }
  };

  const saveFeatured = async (): Promise<void> => {
    setError(null);
    setFeedback(null);
    setSavingFeatured(true);
    try {
      await client.updateFeatured(featured as never);
      setFeedback('Destacados guardados ✓');
      setFeaturedDirty(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingFeatured(false);
    }
  };

  const createBundle = (): void => {
    setBundles((prev) => [...prev, newBundle()]);
    setBundlesDirty(true);
  };

  const updateBundle = (index: number, patch: Partial<Bundle>): void => {
    setBundles((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
    setBundlesDirty(true);
  };

  const addItem = (index: number, item: ProductRef): void => {
    updateBundle(index, { items: [...bundles[index].items, item] });
    setPickerFor(null);
  };

  const removeItem = (bundleIndex: number, itemIndex: number): void => {
    updateBundle(bundleIndex, {
      items: bundles[bundleIndex].items.filter((_, i) => i !== itemIndex),
    });
  };

  const moveBundle = (index: number, direction: -1 | 1): void => {
    const target = index + direction;
    if (target < 0 || target >= bundles.length) return;
    setBundles((prev) => {
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setBundlesDirty(true);
  };

  const moveItem = (bundleIndex: number, itemIndex: number, direction: -1 | 1): void => {
    const target = itemIndex + direction;
    const items = bundles[bundleIndex].items;
    if (target < 0 || target >= items.length) return;
    updateBundle(bundleIndex, {
      items: items.map((item, i) =>
        i === itemIndex ? items[target] : i === target ? items[itemIndex] : item
      ),
    });
  };

  const duplicateBundle = (index: number): void => {
    const source = bundles[index];
    setBundles((prev) => [
      ...prev.slice(0, index + 1),
      {
        ...source,
        id: `${source.id}-copia`,
        title: `${source.title} (copia)`,
        items: [...source.items],
      },
      ...prev.slice(index + 1),
    ]);
    setBundlesDirty(true);
  };

  const confirmDeleteBundle = (): void => {
    if (deleteBundleIndex === null) return;
    setBundles((prev) => prev.filter((_, i) => i !== deleteBundleIndex));
    setBundlesDirty(true);
    setDeleteBundleIndex(null);
  };

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) &&
      !p.name.startsWith('__') &&
      (!pickerCategory || categoryMatches(p.category, pickerCategory))
  );

  const addFeaturedStaple = (item: ProductRef): void => {
    setFeatured((prev) => ({
      ...prev,
      featuredStaples: [...prev.featuredStaples, item],
    }));
    setFeaturedDirty(true);
    setPickerFor(null);
  };

  const removeFeaturedStaple = (index: number): void => {
    setFeatured((prev) => ({
      ...prev,
      featuredStaples: prev.featuredStaples.filter((_, i) => i !== index),
    }));
    setFeaturedDirty(true);
  };

  const moveStaple = (index: number, direction: -1 | 1): void => {
    const target = index + direction;
    const items = featured.featuredStaples;
    if (target < 0 || target >= items.length) return;
    setFeatured((prev) => ({
      ...prev,
      featuredStaples: items.map((item, i) =>
        i === index ? items[target] : i === target ? items[index] : item
      ),
    }));
    setFeaturedDirty(true);
  };

  const toggleCategory = (key: string, target: 'primary' | 'secondary'): void => {
    setFeatured((prev) => {
      const list = target === 'primary' ? prev.primaryCategories : prev.secondaryCategories;
      const exists = list.some((entry) => categoryMatches(entry, key));
      const next = exists ? list.filter((entry) => !categoryMatches(entry, key)) : [...list, key];
      return target === 'primary'
        ? { ...prev, primaryCategories: next }
        : { ...prev, secondaryCategories: next };
    });
    setFeaturedDirty(true);
  };

  const bundleToDelete = deleteBundleIndex !== null ? bundles[deleteBundleIndex] : undefined;

  return (
    <main role="main" aria-label="Vitrina">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Vitrina</h1>
          <span className="cm-page-header__subtitle">
            Combos promocionales, productos destacados y categorías visibles en la portada
          </span>
        </div>
        <div className="cm-page-header__actions">
          <button
            type="button"
            className="btn--sm btn--ghost"
            onClick={createBundle}
            aria-label="+ Nuevo combo"
          >
            <Icon name="plus" size={14} />
            <span>Nuevo combo</span>
          </button>
          <button
            type="button"
            className="btn--primary"
            onClick={() => void saveBundles()}
            disabled={!bundlesDirty || savingBundles}
          >
            Guardar combos
          </button>
        </div>
      </div>

      {error && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span>{error}</span>
        </div>
      )}
      {feedback && (
        <div className="cm-feedback cm-feedback--success" role="status">
          <span>{feedback}</span>
        </div>
      )}
      {loading && <TableSkeleton rows={4} label="Cargando…" />}

      <section aria-label="Combos" className="cm-section">
        <div className="cm-card__header">
          <h2>Combos ({bundles.length})</h2>
          {bundlesDirty && <Badge tone="warning">Cambios sin guardar</Badge>}
        </div>

        {bundles.length === 0 && (
          <EmptyState
            icon="sparkles"
            title="No hay combos."
            description="Crea un combo para agrupar productos complementarios con un precio especial en portada."
            action={
              <button type="button" className="btn--primary" onClick={createBundle}>
                <Icon name="plus" size={14} />
                <span>Crear primer combo</span>
              </button>
            }
          />
        )}

        <div className="cm-bundle-list">
          {bundles.map((bundle, index) => (
            <fieldset key={index} className="cm-bundle-card">
              <legend className="cm-bundle-card__legend">Combo {index + 1}</legend>
              <div className="cm-form-grid cm-bundle-fields">
                <label className="cm-field">
                  <span className="cm-field__label">ID</span>
                  <input
                    value={bundle.id}
                    onChange={(e) => updateBundle(index, { id: e.currentTarget.value })}
                    aria-label={`ID del combo ${index + 1}`}
                  />
                </label>
                <label className="cm-field">
                  <span className="cm-field__label">Título</span>
                  <input
                    value={bundle.title}
                    onChange={(e) => updateBundle(index, { title: e.currentTarget.value })}
                    aria-label={`Título del combo ${index + 1}`}
                  />
                </label>
                <label className="cm-field">
                  <span className="cm-field__label">Descripción</span>
                  <input
                    value={bundle.description}
                    onChange={(e) => updateBundle(index, { description: e.currentTarget.value })}
                    aria-label={`Descripción del combo ${index + 1}`}
                  />
                </label>
                <label className="cm-field">
                  <span className="cm-field__label">Precio bundle (CLP)</span>
                  <input
                    type="number"
                    min="0"
                    value={bundle.bundlePrice ?? ''}
                    onChange={(e) =>
                      updateBundle(index, {
                        bundlePrice:
                          e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value),
                      })
                    }
                    aria-label={`Precio del combo ${index + 1}`}
                  />
                </label>
              </div>

              <ul aria-label={`Items del combo ${index + 1}`} className="cm-bundle-items">
                {bundle.items.map((item, itemIndex) => (
                  <li key={`${item.category}-${item.name}`} className="cm-bundle-item">
                    <span className="cm-bundle-item__label">
                      <strong>{item.name}</strong>{' '}
                      <Badge tone="neutral">{categoryLabel(categories, item.category)}</Badge>
                    </span>
                    <span className="cm-row-actions">
                      <button
                        type="button"
                        className="btn--sm btn--ghost"
                        onClick={() => moveItem(index, itemIndex, -1)}
                        aria-label="Subir item"
                      >
                        Subir
                      </button>
                      <button
                        type="button"
                        className="btn--sm btn--ghost"
                        onClick={() => moveItem(index, itemIndex, 1)}
                        aria-label="Bajar item"
                      >
                        Bajar
                      </button>
                      <button
                        type="button"
                        className="btn--sm btn--danger"
                        onClick={() => removeItem(index, itemIndex)}
                        aria-label={`Quitar ${item.name}`}
                      >
                        Quitar
                      </button>
                    </span>
                  </li>
                ))}
              </ul>

              <div className="cm-bundle-actions">
                <button
                  type="button"
                  className="btn--sm"
                  onClick={() => setPickerFor({ bundleIndex: index })}
                  aria-label="+ Agregar producto"
                >
                  <Icon name="plus" size={13} />
                  <span>Agregar producto</span>
                </button>
                <button type="button" className="btn--sm" onClick={() => duplicateBundle(index)}>
                  <Icon name="copy" size={13} />
                  <span>Duplicar</span>
                </button>
                <button
                  type="button"
                  className="btn--sm btn--ghost"
                  onClick={() => moveBundle(index, -1)}
                  aria-label={`Subir combo ${index + 1}`}
                  disabled={index === 0}
                >
                  Subir
                </button>
                <button
                  type="button"
                  className="btn--sm btn--ghost"
                  onClick={() => moveBundle(index, 1)}
                  aria-label={`Bajar combo ${index + 1}`}
                  disabled={index === bundles.length - 1}
                >
                  Bajar
                </button>
                <button
                  type="button"
                  className="btn--sm btn--danger"
                  onClick={() => setDeleteBundleIndex(index)}
                  aria-label={`Eliminar combo ${index + 1}`}
                >
                  <Icon name="trash" size={13} />
                  <span>Eliminar</span>
                </button>
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      {pickerFor && (
        <section aria-label="Buscar producto" className="cm-section">
          <div className="cm-card__header">
            <h3>Buscar producto para agregar</h3>
            <button type="button" className="btn--sm" onClick={() => setPickerFor(null)}>
              Cancelar
            </button>
          </div>
          <div className="cm-bundle-picker-controls">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              placeholder="Nombre del producto…"
              aria-label="Buscar producto"
              className="cm-bundle-picker-search"
              autoFocus
            />
            <select
              value={pickerCategory}
              onChange={(e) => setPickerCategory(e.currentTarget.value)}
              aria-label="Filtrar por categoría"
            >
              <option value="">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.key} value={c.key}>
                  {categoryVisibleName(c)}
                </option>
              ))}
            </select>
          </div>
          <ul className="cm-bundle-picker-list">
            {filteredProducts.slice(0, 30).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="btn--sm cm-bundle-picker-option"
                  aria-label={`${p.name} (${categoryLabel(categories, p.category)})`}
                  onClick={() => {
                    const item = { category: p.category, name: p.name };
                    if (pickerFor === 'featured') addFeaturedStaple(item);
                    else addItem(pickerFor.bundleIndex, item);
                  }}
                >
                  <span>{p.name}</span>
                  <Badge tone="neutral">{categoryLabel(categories, p.category)}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Destacados" className="cm-section">
        <div className="cm-card__header">
          <h2>Destacados</h2>
          <div className="cm-section-actions">
            {featuredDirty && <Badge tone="warning">Cambios sin guardar</Badge>}
            <button
              type="button"
              className="btn--sm"
              onClick={() => setPickerFor('featured')}
              aria-label="+ Agregar destacado"
            >
              <Icon name="plus" size={13} />
              <span>Agregar destacado</span>
            </button>
            <button
              type="button"
              className="btn--sm btn--primary"
              onClick={() => void saveFeatured()}
              disabled={!featuredDirty || savingFeatured}
            >
              Guardar destacados
            </button>
          </div>
        </div>

        <h3 className="cm-bundle-subheading">Productos destacados</h3>
        <ul aria-label="Productos destacados" className="cm-bundle-items cm-bundle-items--featured">
          {featured.featuredStaples.map((item, index) => (
            <li key={`${item.category}-${item.name}`} className="cm-bundle-item">
              <span className="cm-bundle-item__label">
                <strong>{item.name}</strong>{' '}
                <Badge tone="neutral">{categoryLabel(categories, item.category)}</Badge>
              </span>
              <span className="cm-row-actions">
                <button
                  type="button"
                  className="btn--sm btn--ghost"
                  onClick={() => moveStaple(index, -1)}
                  aria-label="Subir destacado"
                >
                  Subir
                </button>
                <button
                  type="button"
                  className="btn--sm btn--ghost"
                  onClick={() => moveStaple(index, 1)}
                  aria-label="Bajar destacado"
                >
                  Bajar
                </button>
                <button
                  type="button"
                  className="btn--sm btn--danger"
                  onClick={() => removeFeaturedStaple(index)}
                  aria-label={`Quitar destacado ${item.name}`}
                >
                  Quitar
                </button>
              </span>
            </li>
          ))}
        </ul>

        <h3 className="cm-bundle-subheading">Categorías destacadas</h3>
        <div className="cm-two-col">
          <fieldset className="cm-category-group">
            <legend className="cm-bundle-card__legend">Primarias</legend>
            <div className="cm-category-checklist">
              {categories.map((c) => (
                <label key={c.key} className="cm-category-check">
                  <input
                    type="checkbox"
                    checked={featured.primaryCategories.some((entry) =>
                      categoryMatches(entry, c.key)
                    )}
                    onChange={() => toggleCategory(c.key, 'primary')}
                  />
                  <span>{categoryVisibleName(c)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="cm-category-group">
            <legend className="cm-bundle-card__legend">Secundarias</legend>
            <div className="cm-category-checklist">
              {categories.map((c) => (
                <label key={c.key} className="cm-category-check">
                  <input
                    type="checkbox"
                    checked={featured.secondaryCategories.some((entry) =>
                      categoryMatches(entry, c.key)
                    )}
                    onChange={() => toggleCategory(c.key, 'secondary')}
                  />
                  <span>{categoryVisibleName(c)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      <Modal
        open={deleteBundleIndex !== null && bundleToDelete !== undefined}
        title="Eliminar combo"
        onClose={() => setDeleteBundleIndex(null)}
      >
        <p>
          ¿Eliminar{' '}
          <strong>
            {bundleToDelete?.title?.trim() || `Combo ${(deleteBundleIndex ?? 0) + 1}`}
          </strong>
          ?
        </p>
        <p className="cm-field__hint">
          El combo se quitará de la Vitrina cuando guardes los combos.
        </p>
        <div className="cm-modal__footer">
          <button type="button" className="btn--ghost" onClick={() => setDeleteBundleIndex(null)}>
            Cancelar
          </button>
          <button type="button" className="btn--danger" onClick={confirmDeleteBundle}>
            Eliminar combo
          </button>
        </div>
      </Modal>
    </main>
  );
}
