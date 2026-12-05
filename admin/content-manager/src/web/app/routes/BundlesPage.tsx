import { useState, useEffect, useCallback } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import { Badge } from '../ui/Badge.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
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

function newBundle(): Bundle {
  return { id: '', title: '', description: '', items: [] };
}

export function BundlesPage(): React.ReactElement {
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [featured, setFeatured] = useState<FeaturedData>({
    featuredStaples: [],
    primaryCategories: [],
    secondaryCategories: [],
  });
  const [categories, setCategories] = useState<Array<{ key: string }>>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [search, setSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('');
  const [pickerFor, setPickerFor] = useState<{ bundleIndex: number } | 'featured' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      // Plan 115: all reads go through the typed client.
      const [bundlesData, featuredData, categoriesData, productsData] = await Promise.all([
        client.getBundles(),
        client.getFeatured(),
        client.getCategories(),
        client.getProducts({ limit: 200 }),
      ]);
      setBundles(bundlesData.bundles);
      setFeatured(featuredData);
      setCategories(categoriesData.categories);
      setProducts(
        productsData.items.map((p) => ({ id: p.id!, name: p.name, category: p.category }))
      );
      setDirty(false);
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
    try {
      await client.updateBundles(bundles as never);
      setFeedback('Bundles guardados ✓');
      setDirty(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const saveFeatured = async (): Promise<void> => {
    setError(null);
    setFeedback(null);
    try {
      await client.updateFeatured(featured as never);
      setFeedback('Destacados guardados ✓');
      setDirty(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const updateBundle = (index: number, patch: Partial<Bundle>): void => {
    setBundles((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
    setDirty(true);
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
    setDirty(true);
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
    setDirty(true);
  };

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) &&
      !p.name.startsWith('__') &&
      (!pickerCategory || p.category === pickerCategory)
  );

  const addFeaturedStaple = (item: ProductRef): void => {
    setFeatured((prev) => ({
      ...prev,
      featuredStaples: [...prev.featuredStaples, item],
    }));
    setDirty(true);
    setPickerFor(null);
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
    setDirty(true);
  };

  const toggleCategory = (key: string, target: 'primary' | 'secondary'): void => {
    setFeatured((prev) => {
      const list = target === 'primary' ? prev.primaryCategories : prev.secondaryCategories;
      const next = list.includes(key) ? list.filter((c) => c !== key) : [...list, key];
      return target === 'primary'
        ? { ...prev, primaryCategories: next }
        : { ...prev, secondaryCategories: next };
    });
    setDirty(true);
  };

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
            onClick={() => setBundles((prev) => [...prev, newBundle()])}
            aria-label="+ Nuevo combo"
          >
            <Icon name="plus" size={14} />
            <span>Nuevo combo</span>
          </button>
          <button
            type="button"
            className="btn--primary"
            onClick={() => void saveBundles()}
            disabled={!dirty}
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
          {dirty && <Badge tone="warning">Cambios sin guardar</Badge>}
        </div>

        {bundles.length === 0 && (
          <EmptyState
            icon="sparkles"
            title="No hay combos."
            description="Crea un combo para agrupar productos complementarios con un precio especial en portada."
            action={
              <button
                type="button"
                className="btn--primary"
                onClick={() => setBundles((prev) => [...prev, newBundle()])}
              >
                <Icon name="plus" size={14} />
                <span>Crear primer combo</span>
              </button>
            }
          />
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {bundles.map((bundle, index) => (
            <fieldset
              key={index}
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.9rem 1rem',
              }}
            >
              <legend style={{ padding: '0 0.4rem', fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                Combo {index + 1}
              </legend>
              <div className="cm-form-grid" style={{ marginBottom: '0.75rem' }}>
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

              <ul
                aria-label={`Items del combo ${index + 1}`}
                style={{
                  listStyle: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                  marginBottom: '0.75rem',
                }}
              >
                {bundle.items.map((item, itemIndex) => (
                  <li
                    key={`${item.category}-${item.name}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      padding: '0.35rem 0.6rem',
                      background: 'var(--color-surface-subtle)',
                      borderRadius: 'var(--radius-sm)',
                    }}
                  >
                    <span>
                      <strong>{item.name}</strong> <Badge tone="neutral">{item.category}</Badge>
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

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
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
                  onClick={() => {
                    if (!window.confirm('¿Eliminar este combo del bundle?')) return;
                    setBundles((prev) => prev.filter((_, i) => i !== index));
                    setDirty(true);
                  }}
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
          <div
            style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}
          >
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              placeholder="Nombre del producto…"
              style={{ flex: '1 1 220px' }}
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
                  {c.key}
                </option>
              ))}
            </select>
          </div>
          <ul
            style={{
              listStyle: 'none',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '0.4rem',
              maxHeight: '220px',
              overflowY: 'auto',
            }}
          >
            {filteredProducts.slice(0, 30).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="btn--sm"
                  aria-label={`${p.name} (${p.category})`}
                  style={{ width: '100%', justifyContent: 'space-between' }}
                  onClick={() => {
                    const item = { category: p.category, name: p.name };
                    if (pickerFor === 'featured') addFeaturedStaple(item);
                    else addItem(pickerFor.bundleIndex, item);
                  }}
                >
                  <span>{p.name}</span>
                  <Badge tone="neutral">{p.category}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Destacados" className="cm-section">
        <div className="cm-card__header">
          <h2>Destacados</h2>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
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
              disabled={!dirty}
            >
              Guardar destacados
            </button>
          </div>
        </div>

        <h3 style={{ marginBottom: '0.5rem' }}>Productos destacados</h3>
        <ul
          aria-label="Productos destacados"
          style={{
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
            marginBottom: '1rem',
          }}
        >
          {featured.featuredStaples.map((item, index) => (
            <li
              key={`${item.category}-${item.name}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.35rem 0.65rem',
                background: 'var(--color-surface-subtle)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <span>
                <strong>{item.name}</strong> <Badge tone="neutral">{item.category}</Badge>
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
                  onClick={() =>
                    setFeatured((prev) => ({
                      ...prev,
                      featuredStaples: prev.featuredStaples.filter((_, i) => i !== index),
                    }))
                  }
                  aria-label={`Quitar destacado ${item.name}`}
                >
                  Quitar
                </button>
              </span>
            </li>
          ))}
        </ul>

        <h3 style={{ marginBottom: '0.5rem' }}>Categorías destacadas</h3>
        <div className="cm-two-col">
          <fieldset
            style={{
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)',
              padding: '0.75rem',
            }}
          >
            <legend style={{ padding: '0 0.35rem', fontWeight: 600, fontSize: 'var(--text-sm)' }}>
              Primarias
            </legend>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                gap: '0.35rem',
              }}
            >
              {categories.map((c) => (
                <label
                  key={c.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: 'var(--text-sm)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={featured.primaryCategories.includes(c.key)}
                    onChange={() => toggleCategory(c.key, 'primary')}
                  />
                  <span>{c.key}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset
            style={{
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)',
              padding: '0.75rem',
            }}
          >
            <legend style={{ padding: '0 0.35rem', fontWeight: 600, fontSize: 'var(--text-sm)' }}>
              Secundarias
            </legend>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                gap: '0.35rem',
              }}
            >
              {categories.map((c) => (
                <label
                  key={c.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: 'var(--text-sm)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={featured.secondaryCategories.includes(c.key)}
                    onChange={() => toggleCategory(c.key, 'secondary')}
                  />
                  <span>{c.key}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>
    </main>
  );
}
