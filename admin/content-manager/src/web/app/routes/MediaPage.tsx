import { useEffect, useRef, useState } from 'react';
import {
  ContentManagerClient,
  type MediaIntentType,
  type MediaUploadRequest,
} from '../../api/client.ts';
import { MEDIA_STATUS_LABEL } from '../components/statusLabels.ts';
import { useFeedback } from '../hooks/useFeedback.ts';
import { useResource } from '../hooks/useResource.ts';
import { Badge, type BadgeTone } from '../ui/Badge.tsx';
import { StatCard } from '../ui/StatCard.tsx';
import { Icon } from '../ui/Icon.tsx';

const client = new ContentManagerClient();

const PRODUCTS_PAGE_LIMIT = 200;
const MAX_PRODUCT_PAGES = 50;
const MAX_POLL_ATTEMPTS = 120;
const TERMINAL_INTENT_STATUSES = ['succeeded', 'failed', 'cancelled', 'applied'];

const STATUS_COUNT_LABEL: Record<string, string> = {
  active: 'Activos',
  orphan: 'Huérfanos',
  generated: 'Generados',
  staged: 'En staging',
  missing: 'Faltantes',
  pending: 'Pendientes',
  running: 'En ejecución',
  succeeded: 'Completados',
  failed: 'Fallidos',
  cancelled: 'Cancelados',
  applied: 'Aplicados',
};

const INTENT_TYPE_LABEL: Record<string, string> = {
  avif: 'AVIF',
  variant: 'Variante 480',
  og: 'OG',
  'og-delete': 'Eliminar OG',
};

async function fetchAllProductOptions(): Promise<ProductOption[]> {
  const products: ProductOption[] = [];
  for (let page = 1; page <= MAX_PRODUCT_PAGES; page += 1) {
    const result = await client.getProducts({ page, limit: PRODUCTS_PAGE_LIMIT });
    const items = (result.items ?? []) as unknown as ProductOption[];
    products.push(...items);
    const total = typeof result.total === 'number' ? result.total : products.length;
    if (items.length < PRODUCTS_PAGE_LIMIT || products.length >= total) break;
  }
  return products;
}

interface MediaEntry {
  path: string;
  name: string;
  size: number;
  ext: string;
  status: 'active' | 'orphan' | 'generated' | 'staged' | 'missing';
  productName?: string;
}

interface MediaIntent {
  id: string;
  type: string;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'applied';
  progress: number;
  target_path?: string;
  product_id?: string;
  category_slug?: string;
  errors: string[];
}

interface CategoryEntry {
  key: string;
  slug: string;
  display_name?: { default?: string };
}

interface ProductOption {
  id: string;
  name: string;
}

export function MediaPage(): React.ReactElement {
  // Plan 242: the inventory read (data/loading/error/reload) and the
  // best-effort option lists come from useResource; transient notices go
  // through useFeedback. Request order is unchanged: media first, then
  // categories and products together.
  const media = useResource<{
    items: MediaEntry[];
    summary: Record<string, number>;
    intents: MediaIntent[];
  }>(() => client.getMedia(), []);
  const options = useResource<{
    categories: CategoryEntry[];
    products: ProductOption[];
  }>(async () => {
    const [categoriesData, productsData] = await Promise.all([
      client.getCategories(),
      fetchAllProductOptions(),
    ]);
    return {
      categories: categoriesData.categories as unknown as CategoryEntry[],
      products: productsData,
    };
  }, []);
  const { feedback, notify, clear } = useFeedback();

  const items = media.data?.items ?? [];
  const intents = media.data?.intents ?? [];
  const summary: Record<string, number> = media.data?.summary ?? {};
  const categories = options.data?.categories ?? [];
  const products = options.data?.products ?? [];
  const loading = media.loading;

  const [filter, setFilter] = useState<string>('all');
  // Plan 127 F2.4: multi-select for batch intent operations.
  const [selectedIntents, setSelectedIntents] = useState<Set<string>>(new Set());
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadState, setUploadState] = useState<{
    staged_file: string;
    sha256: string;
    size: number;
    content_type: string;
  } | null>(null);
  const [targetPath, setTargetPath] = useState('');
  const [productId, setProductId] = useState('');
  const [intentType, setIntentType] = useState<'avif' | 'variant'>('avif');
  const [ogCategory, setOgCategory] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const pollTimers = useRef<Map<string, number>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const timer of pollTimers.current.values()) window.clearTimeout(timer);
      pollTimers.current.clear();
    };
  }, []);

  // Poll one intent until it reaches a terminal state (or disappears / the
  // deterministic attempt cap is reached). Timers are tracked and cleared on
  // unmount so navigating away never leaves a runaway polling loop.
  const pollIntent = async (id: string, attempt = 0): Promise<void> => {
    if (!mountedRef.current || pollTimers.current.has(id)) return;
    try {
      const d = (await client.getMedia()) as unknown as { intents: MediaIntent[] };
      if (!mountedRef.current) return;
      const current = d.intents.find((intent) => intent.id === id);
      const done =
        !current ||
        TERMINAL_INTENT_STATUSES.includes(current.status) ||
        attempt >= MAX_POLL_ATTEMPTS;
      if (done) {
        media.reload();
        return;
      }
      const timer = window.setTimeout(() => {
        pollTimers.current.delete(id);
        void pollIntent(id, attempt + 1);
      }, 600);
      pollTimers.current.set(id, timer);
    } catch {
      pollTimers.current.delete(id);
      if (mountedRef.current) media.reload();
    }
  };

  const handleFile = async (file: File | undefined): Promise<void> => {
    clear();
    setUploadState(null);
    if (!file) return;
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolvePromise, reject) => {
        const reader = new FileReader();
        reader.onload = (): void => {
          const result = String(reader.result ?? '');
          resolvePromise(result.split(',')[1] ?? '');
        };
        reader.onerror = (): void => reject(new Error('No se pudo leer el archivo'));
        reader.readAsDataURL(file);
      });

      const contentType =
        file.type ||
        (file.name.toLowerCase().endsWith('.png') ? 'image/png' : 'application/octet-stream');
      const target = `assets/images/${file.name}`;
      setTargetPath(target);
      setFileName(file.name);

      const res = await client.uploadMedia({
        data: base64,
        targetPath: target,
        content_type: contentType as MediaUploadRequest['content_type'],
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        notify(
          'error',
          (body as { error?: { message?: string } }).error?.message ?? `Error ${res.status}`
        );
        return;
      }
      const body = (await res.json()) as {
        staged_file: string;
        sha256: string;
        size: number;
        content_type: string;
      };
      setUploadState(body);
      notify(
        'success',
        `Archivo ${file.name} inspeccionado y en staging (${Math.round(body.size / 1024)} KB)`
      );
    } catch (err) {
      notify('error', (err as Error).message || 'No se pudo subir el archivo.');
    } finally {
      setUploading(false);
    }
  };

  const createIntent = async (
    type: MediaIntentType,
    extra: { category_slug?: string } = {}
  ): Promise<void> => {
    clear();
    if (type === 'avif' || type === 'variant') {
      if (!uploadState || !targetPath || !productId) {
        notify('error', 'Sube un archivo, elige destino y producto');
        return;
      }
    }
    try {
      await client.createIntent({
        type,
        staged_file: uploadState?.staged_file,
        // Plan 089: OG intents target the category's canonical OG asset;
        // the shared upload-destination input does not apply to them.
        target_path:
          type === 'og' || type === 'og-delete'
            ? `assets/images/og/categories/${String(extra.category_slug ?? '')}.png`
            : targetPath,
        product_id: productId,
        ...extra,
      });
    } catch (err) {
      notify('error', (err as Error).message);
      return;
    }
    notify('success', 'Intent creado — ejecútalo para generar los derivados');
    setUploadState(null);
    setFileName(null);
    media.reload();
  };

  const intentAction = async (
    id: string,
    action: 'run' | 'cancel' | 'discard' | 'apply'
  ): Promise<void> => {
    clear();
    try {
      if (action === 'run') await client.runIntent(id);
      else if (action === 'cancel') await client.cancelIntent(id);
      else if (action === 'apply') await client.applyIntent(id);
      else await client.discardIntent(id);
    } catch (err) {
      notify('error', (err as Error).message);
      return;
    }
    notify(
      'success',
      `Intent ${action === 'apply' ? 'aplicado' : action === 'run' ? 'en ejecución' : action === 'discard' ? 'descartado' : 'cancelado'}`
    );
    if (action === 'run') {
      void pollIntent(id);
    } else {
      media.reload();
    }
  };

  const handleBatch = async (action: 'run' | 'cancel' | 'discard'): Promise<void> => {
    const ids = [...selectedIntents];
    if (ids.length === 0) return;
    clear();
    let body: { applied: number; skipped: Array<{ id: string; reason: string }> };
    try {
      body = await client.batchIntents({ action, ids });
    } catch (err) {
      notify('error', (err as Error).message);
      return;
    }
    notify(
      'success',
      `Batch ${action}: ${body.applied} aplicados` +
        (body.skipped.length > 0 ? `, ${body.skipped.length} omitidos` : '') +
        ' ✓'
    );
    setSelectedIntents(new Set());
    if (action === 'run') {
      const skippedIds = new Set(body.skipped.map((item) => item.id));
      for (const id of ids) {
        if (!skippedIds.has(id)) void pollIntent(id);
      }
    } else {
      media.reload();
    }
  };

  const toggleIntent = (id: string, checked: boolean): void => {
    setSelectedIntents((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const statusCounts = (): Record<string, number> => {
    const counts: Record<string, number> = {};
    for (const intent of intents) {
      counts[intent.status] = (counts[intent.status] ?? 0) + 1;
    }
    return counts;
  };

  const filtered = filter === 'all' ? items : items.filter((i) => i.status === filter);

  // Plan 242: exactly one alert and one status banner, same roles/styles as
  // the previous setError/setFeedback pair. Action notices win over the
  // inventory load error, matching the old last-write-wins display.
  const actionError = feedback?.kind === 'error' ? feedback.message : null;
  const alertMessage = actionError ?? media.error;
  const statusMessage = feedback && feedback.kind !== 'error' ? feedback.message : null;

  const statusTone = (s: string): BadgeTone => {
    if (s === 'active' || s === 'succeeded' || s === 'applied') return 'success';
    if (s === 'failed' || s === 'missing') return 'danger';
    if (s === 'orphan' || s === 'pending' || s === 'staged') return 'warning';
    if (s === 'running' || s === 'generated') return 'info';
    return 'neutral';
  };

  return (
    <main role="main" aria-label="Medios">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Medios y derivados ({(summary.total ?? 0).toLocaleString('es-CL')} archivos)</h1>
          <span className="cm-page-header__subtitle">
            Sube imágenes, genera derivados AVIF/WebP y administra imágenes OG de categorías
          </span>
        </div>
      </div>

      <section className="cm-kpi-grid" aria-label="Resumen de medios">
        <StatCard
          label="Activos"
          value={(summary.active ?? 0).toLocaleString('es-CL')}
          tone="success"
          active={filter === 'active'}
          onClick={() => setFilter(filter === 'active' ? 'all' : 'active')}
        />
        <StatCard
          label="Huérfanos"
          value={(summary.orphans ?? 0).toLocaleString('es-CL')}
          tone={(summary.orphans ?? 0) > 0 ? 'warning' : 'neutral'}
          active={filter === 'orphan'}
          onClick={() => setFilter(filter === 'orphan' ? 'all' : 'orphan')}
        />
        <StatCard
          label="Generados"
          value={(summary.generated ?? 0).toLocaleString('es-CL')}
          tone="brand"
          active={filter === 'generated'}
          onClick={() => setFilter(filter === 'generated' ? 'all' : 'generated')}
        />
        <StatCard
          label="Faltantes"
          value={(summary.missing ?? 0).toLocaleString('es-CL')}
          tone={(summary.missing ?? 0) > 0 ? 'danger' : 'neutral'}
          active={filter === 'missing'}
          onClick={() => setFilter(filter === 'missing' ? 'all' : 'missing')}
        />
      </section>

      {alertMessage && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span>{alertMessage}</span>
        </div>
      )}
      {statusMessage && (
        <div className="cm-feedback cm-feedback--success" role="status">
          <span>{statusMessage}</span>
        </div>
      )}
      {loading && <p aria-live="polite">Cargando…</p>}

      <section aria-label="Subir y crear intent" className="cm-card">
        <div className="cm-card__header">
          <h2>Ingesta y derivados</h2>
          <span className="cm-field__hint">1. Subir archivo → 2. Destino → 3. Crear y aplicar</span>
        </div>

        <div className="cm-form-grid">
          <div className="cm-field cm-field--full">
            <label
              className={`cm-dropzone${dragOver ? ' is-dragover' : ''}`}
              style={{
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.85rem',
                flexWrap: 'wrap',
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <div>
                <div className="cm-dropzone__title">
                  <span className="cm-step-badge">1</span>
                  Archivo de imagen (PNG, JPG, WebP, AVIF o GIF)
                </div>
                <div className="cm-dropzone__sub">
                  {uploading ? (
                    'Subiendo archivo…'
                  ) : fileName ? (
                    <span>
                      Seleccionado: <strong>{fileName}</strong>
                    </span>
                  ) : (
                    'Arrastra una foto aquí o haz clic para seleccionar desde tu equipo.'
                  )}
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="file"
                  className="cm-sr-only"
                  accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                  onChange={(e) => void handleFile(e.currentTarget.files?.[0])}
                />
                <span className="cm-dropzone__trigger">
                  <Icon name="upload" size={14} />
                  <span>{fileName ? 'Cambiar archivo' : 'Elegir imagen'}</span>
                </span>
                {fileName && <Badge tone="info">{fileName}</Badge>}
              </div>
            </label>
          </div>

          <label className="cm-field">
            <span className="cm-field__label">
              <span className="cm-step-badge">2</span>Destino
            </span>
            <input
              type="text"
              value={targetPath}
              onChange={(e) => setTargetPath(e.currentTarget.value)}
              placeholder="assets/images/producto.png"
              aria-label="Ruta destino"
            />
          </label>

          <label className="cm-field">
            <span className="cm-field__label">Producto</span>
            <select
              value={productId}
              onChange={(e) => setProductId(e.currentTarget.value)}
              aria-label="Producto destino"
            >
              <option value="">Elegir…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="cm-field">
            <span className="cm-field__label">Tipo de derivado</span>
            <select
              value={intentType}
              onChange={(e) => setIntentType(e.currentTarget.value as 'avif' | 'variant')}
              aria-label="Tipo de derivado"
            >
              <option value="avif">AVIF</option>
              <option value="variant">Variante 480</option>
            </select>
          </label>

          <div
            className="cm-field"
            style={{ justifyContent: 'flex-end', alignItems: 'flex-start' }}
          >
            <button
              type="button"
              className="btn--primary"
              onClick={() => void createIntent(intentType)}
              disabled={loading || uploading}
            >
              <Icon name="plus" size={14} />
              <span>Crear intent</span>
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: '1rem',
            paddingTop: '0.85rem',
            borderTop: '1px solid var(--color-border)',
            display: 'flex',
            gap: '0.6rem',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <label className="cm-filter-field">
            <span>OG de categoría:</span>
            <select
              value={ogCategory}
              onChange={(e) => setOgCategory(e.currentTarget.value)}
              aria-label="Categoría OG"
            >
              <option value="">Elegir…</option>
              {categories.map((c) => (
                <option key={c.key} value={c.slug ?? c.key}>
                  {c.display_name?.default ?? c.key}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn--sm"
            onClick={() => void createIntent('og', { category_slug: ogCategory })}
            disabled={!ogCategory || loading || uploading}
          >
            Generar OG
          </button>
          <button
            type="button"
            className="btn--sm btn--danger"
            onClick={() => void createIntent('og-delete', { category_slug: ogCategory })}
            disabled={!ogCategory || loading || uploading}
          >
            Eliminar OG
          </button>
        </div>
      </section>

      <section aria-label="Intents" className="cm-card">
        <div className="cm-card__header">
          <div>
            <h2>Intents ({intents.length})</h2>
            {intents.length > 0 && (
              <p className="cm-field__hint">
                {Object.entries(statusCounts())
                  .map(([status, count]) => `${STATUS_COUNT_LABEL[status] ?? status}: ${count}`)
                  .join(' · ')}
              </p>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge tone={selectedIntents.size > 0 ? 'brand' : 'neutral'}>
              {selectedIntents.size} seleccionados
            </Badge>
            <button
              type="button"
              className="btn--sm"
              onClick={() => void handleBatch('run')}
              disabled={selectedIntents.size === 0}
            >
              Ejecutar seleccionados
            </button>
            <button
              type="button"
              className="btn--sm"
              onClick={() => void handleBatch('cancel')}
              disabled={selectedIntents.size === 0}
            >
              Cancelar seleccionados
            </button>
            <button
              type="button"
              className="btn--sm btn--danger"
              onClick={() => {
                if (
                  window.confirm(
                    `¿Descartar ${selectedIntents.size} intents seleccionados? Solo se elimina staging.`
                  )
                ) {
                  void handleBatch('discard');
                }
              }}
              disabled={selectedIntents.size === 0}
            >
              Descartar seleccionados
            </button>
          </div>
        </div>

        {intents.length === 0 && <p className="cm-field__hint">No hay intents pendientes.</p>}
        {intents.length > 0 && (
          <div className="cm-table-wrap">
            <table className="cm-table" aria-label="Intents de medios">
              <thead>
                <tr>
                  <th style={{ width: '2.25rem' }}>
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todos los intents"
                      checked={intents.length > 0 && selectedIntents.size === intents.length}
                      onChange={(e) => {
                        setSelectedIntents(
                          e.target.checked ? new Set(intents.map((i) => i.id)) : new Set()
                        );
                      }}
                    />
                  </th>
                  <th>Intent</th>
                  <th>Tipo</th>
                  <th>Estado</th>
                  <th>Progreso</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {intents.map((intent) => (
                  <tr key={intent.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar intent ${intent.id}`}
                        checked={selectedIntents.has(intent.id)}
                        onChange={(e) => toggleIntent(intent.id, e.target.checked)}
                      />
                    </td>
                    <td>
                      <code>{intent.id}</code>
                      <div className="cm-field__hint">{intent.target_path ?? ''}</div>
                      {intent.errors.length > 0 && (
                        <div className="cm-field__error">{intent.errors.join('; ')}</div>
                      )}
                    </td>
                    <td>
                      <Badge tone="neutral">{INTENT_TYPE_LABEL[intent.type] ?? intent.type}</Badge>
                    </td>
                    <td>
                      <Badge tone={statusTone(intent.status)}>
                        {MEDIA_STATUS_LABEL[intent.status] ?? intent.status}
                      </Badge>
                    </td>
                    <td>
                      <progress max={100} value={intent.progress} style={{ width: '84px' }} />
                    </td>
                    <td>
                      <div className="cm-row-actions">
                        {(intent.status === 'pending' ||
                          intent.status === 'failed' ||
                          intent.status === 'cancelled') && (
                          <button
                            type="button"
                            className="btn--sm btn--primary"
                            onClick={() => void intentAction(intent.id, 'run')}
                          >
                            Ejecutar
                          </button>
                        )}
                        {intent.status === 'running' && (
                          <button
                            type="button"
                            className="btn--sm"
                            onClick={() => void intentAction(intent.id, 'cancel')}
                          >
                            Cancelar
                          </button>
                        )}
                        {intent.status === 'succeeded' && (
                          <button
                            type="button"
                            className="btn--sm btn--primary"
                            onClick={() => void intentAction(intent.id, 'apply')}
                          >
                            Aplicar
                          </button>
                        )}
                        {intent.status !== 'running' && (
                          <button
                            type="button"
                            className="btn--sm btn--ghost"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `¿Descartar el intent ${intent.id}? Solo se elimina staging.`
                                )
                              ) {
                                void intentAction(intent.id, 'discard');
                              }
                            }}
                          >
                            Descartar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label="Inventario" className="cm-card">
        <div className="cm-card__header">
          <h2>Inventario ({filtered.length})</h2>
          <label className="cm-filter-field">
            <span>Estado:</span>
            <select value={filter} onChange={(e) => setFilter(e.currentTarget.value)}>
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="orphan">Huérfanos</option>
              <option value="generated">Generados</option>
              <option value="staged">Staging</option>
              <option value="missing">Faltantes</option>
            </select>
          </label>
        </div>
        <div className="cm-table-wrap">
          <table className="cm-table" aria-label="Inventario de medios">
            <thead>
              <tr>
                <th>Archivo</th>
                <th>Estado</th>
                <th>Producto</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <tr key={entry.path}>
                  <td>
                    <code>{entry.path}</code>
                  </td>
                  <td>
                    <Badge tone={statusTone(entry.status)}>
                      {MEDIA_STATUS_LABEL[entry.status] ?? entry.status}
                    </Badge>
                  </td>
                  <td>{entry.productName ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
