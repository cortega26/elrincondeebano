import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { ContentManagerClient, ApiRequestError } from '../../api/client.ts';
import type { ProductResponse } from '../../api/client.ts';
import type { CategoryRecord } from '../../../shared/schemas/category.ts';
import {
  buildUndoEntry,
  computeUndoActions,
  loadStack,
  saveStack,
  moveEntryOnSuccess,
} from './undo.ts';
import { useProductsQuery } from '../components/useProductsQuery.ts';
import { FilterBar } from '../components/FilterBar.tsx';
import { BulkOpsBar, BULK_ACTION_LABEL, formatBulkValue } from '../components/BulkOpsBar.tsx';
import { ConfirmProductActionModal, DuplicateProductModal } from '../components/ProductDialogs.tsx';
import { ProductList } from '../components/ProductList.tsx';
import { ProductInspector } from '../components/ProductInspector.tsx';
import { Feedback } from '../components/Feedback.tsx';
import { CatalogKpiStrip, type CatalogKpiMetrics } from '../components/CatalogKpiStrip.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import type { UndoEntry } from './undo.ts';

// Plan 271: ProductForm (y con él zod) solo se descarga al abrir el alta o la
// edición; antes viajaba en el chunk inicial porque ProductsPage es la ruta
// index. Se preserva el export named para los consumidores.
const ProductForm = lazy(() =>
  import('../components/ProductForm.tsx').then((m) => ({ default: m.ProductForm }))
);

// Plan 271: mismo aviso accesible que el fallback de rutas del plan 241.
function ProductFormPending(): React.ReactElement {
  return (
    <div className="route-loading" role="status">
      Cargando…
    </div>
  );
}

const client = new ContentManagerClient();

interface BulkChange {
  product_id: string;
  name: string;
  field: string;
  old_value: number | boolean | string;
  new_value: number | boolean | string;
}

type ProductConfirmKind = 'archive' | 'restore' | 'purge';

interface PendingProductConfirm {
  kind: ProductConfirmKind;
  product: ProductResponse;
}

interface BulkConfirmState {
  action: string;
  value: number | boolean | string;
  ids: string[];
  scope: 'page' | 'all' | 'selection';
  count: number;
}

// Plan 128: the reorder endpoint requires the FULL catalog id list (409
// REORDER_SCOPE_AMBIGUOUS otherwise). The default view hides archived
// products, so fetch them and append their ids in server order — archived
// products land at the end of the new global order (index N..N+k). With no
// archived products the payload is unchanged.
type ProductQuery = NonNullable<Parameters<ContentManagerClient['getProducts']>[0]>;

// Plan 173: page a filtered product query until exhausted (the server clamps
// limit at 200). Single pagination loop shared by the archived fetch and the
// clamped-view fetch below. Exported for unit tests.
export async function fetchAllProductIds(
  client: ContentManagerClient,
  baseParams: ProductQuery
): Promise<string[]> {
  const ids: string[] = [];
  const pageSize = 200;
  for (let page = 1; ; page += 1) {
    const result = await client.getProducts({ ...baseParams, page, limit: pageSize });
    ids.push(...result.items.filter((p) => p.id).map((p) => p.id!));
    if (result.items.length < pageSize) break;
  }
  return ids;
}

// Plan 173: exported for unit tests alongside fetchAllProductIds.
export async function reorderWithFullCatalog(
  client: ContentManagerClient,
  visibleIds: string[]
): Promise<void> {
  const archivedIds = await fetchAllProductIds(client, { archived: true });
  await client.reorderProducts([...visibleIds, ...archivedIds]);
}

export function ProductsPage(): React.ReactElement {
  const {
    data,
    loading,
    loadError,
    reload,
    q,
    category,
    archived,
    outOfStock,
    minPrice,
    maxPrice,
    discountedOnly,
    minDiscount,
    maxDiscount,
    page,
    limit,
    filters,
    activeFilterCount,
    setFilterParam,
    clearFilters,
  } = useProductsQuery();
  // Plan 093: operation errors render inline (never destroy the page/form);
  // `loadError` (from the query hook) is reserved for initial-load failures.
  const [opError, setOpError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ProductResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ProductResponse | null>(null);
  const [creating, setCreating] = useState(false);
  const [bulkPreview, setBulkPreview] = useState<BulkChange[] | null>(null);
  const [bulkAction, setBulkAction] = useState<string>('set_discount_percent');
  const [bulkValue, setBulkValue] = useState<string>('10');
  const [bulkScope, setBulkScope] = useState<'page' | 'all' | 'selection'>('page');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'gallery'>('table');
  const [sortField, setSortField] = useState<string>('order');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [missingImageOnly, setMissingImageOnly] = useState(false);
  const [kpiSnapshot, setKpiSnapshot] = useState<CatalogKpiMetrics | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [productConfirm, setProductConfirm] = useState<PendingProductConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [duplicateTarget, setDuplicateTarget] = useState<ProductResponse | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState<BulkConfirmState | null>(null);
  const [bulkApplying, setBulkApplying] = useState(false);
  // Remote-sync panel retired: it only ever showed "Desactivado — No
  // configurado" and its "sync" collided with Sincronizar tienda
  // (publication). Backend routes stay; nothing here reads sync status.
  const undoStack = useRef<UndoEntry[]>(loadStack('cm-undo-stack'));
  const redoStack = useRef<UndoEntry[]>(loadStack('cm-redo-stack'));
  const dragIndex = useRef<number | null>(null);
  const selectedRef = useRef<ProductResponse | null>(null);
  selectedRef.current = selected;

  useEffect(() => {
    client
      .getCategories()
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  // Plan 097: shortcut-driven actions (Ctrl+E/D, Del, Ctrl+F) + ?new=1.
  const openNew = new URLSearchParams(window.location.search).get('new');
  useEffect(() => {
    if (openNew === '1') {
      setCreating(true);
      // replaceState keeps the URL clean without a remount.
      const url = new URL(window.location.href);
      url.searchParams.delete('new');
      window.history.replaceState({}, '', url.toString());
    }
  }, [openNew]);

  useEffect(() => {
    const onEdit = (): void => {
      if (selectedRef.current) setEditing(selectedRef.current);
    };
    const onDuplicate = (): void => {
      if (selectedRef.current) void handleDuplicate(selectedRef.current);
    };
    const onArchive = (): void => {
      if (selectedRef.current) void handleArchive(selectedRef.current.id!, selectedRef.current.rev);
    };
    const onFocusSearch = (): void => {
      document.getElementById('product-search')?.focus();
    };
    window.addEventListener('cm-edit-selected', onEdit);
    window.addEventListener('cm-duplicate-selected', onDuplicate);
    window.addEventListener('cm-archive-selected', onArchive);
    window.addEventListener('cm-focus-search', onFocusSearch);
    return () => {
      window.removeEventListener('cm-edit-selected', onEdit);
      window.removeEventListener('cm-duplicate-selected', onDuplicate);
      window.removeEventListener('cm-archive-selected', onArchive);
      window.removeEventListener('cm-focus-search', onFocusSearch);
    };
  }, []);

  const filtersActive = Boolean(
    q ||
    category ||
    outOfStock ||
    minPrice ||
    maxPrice ||
    // The default view hides archived products (archived='false' is the
    // implicit baseline, not a user filter); only the explicit 'Archivados'
    // view gates reorder.
    archived === 'true' ||
    // Plan 101: discount filters also gate reorder — the server requires
    // the FULL catalog (409 REORDER_SCOPE_AMBIGUOUS otherwise).
    discountedOnly === 'true' ||
    minDiscount !== '' ||
    maxDiscount !== ''
  );
  const canReorder =
    !!data && !filtersActive && !missingImageOnly && sortField === 'order' && sortDir === 'asc';
  const pageStart = data ? (data.page - 1) * data.limit + 1 : 0;
  const pageEnd = data ? Math.min(data.page * data.limit, data.total) : 0;

  const categoryLabels = new Map(
    categories.map((c) => [c.key, c.display_name?.default ?? c.key] as const)
  );

  useEffect(() => {
    if (!data || filtersActive) return;
    const items = data.items ?? [];
    if (data.total <= items.length) {
      setKpiSnapshot({
        total: data.total,
        inStock: items.filter((p) => p.stock).length,
        outOfStock: items.filter((p) => !p.stock).length,
        discounted: items.filter((p) => (p.discount ?? 0) > 0).length,
        missingImage: items.filter((p) => !p.image_path).length,
        sampled: false,
      });
      return;
    }
    let cancelled = false;
    void client
      .getProducts({ archived: false, page: 1, limit: 200 })
      .then((full) => {
        if (cancelled) return;
        const fullItems = full.items ?? [];
        setKpiSnapshot({
          total: full.total,
          inStock: fullItems.filter((p) => p.stock).length,
          outOfStock: fullItems.filter((p) => !p.stock).length,
          discounted: fullItems.filter((p) => (p.discount ?? 0) > 0).length,
          missingImage: fullItems.filter((p) => !p.image_path).length,
          sampled: full.total > fullItems.length,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setKpiSnapshot({
          total: data.total,
          inStock: items.filter((p) => p.stock).length,
          outOfStock: items.filter((p) => !p.stock).length,
          discounted: items.filter((p) => (p.discount ?? 0) > 0).length,
          missingImage: items.filter((p) => !p.image_path).length,
          sampled: true,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [data, filtersActive]);

  const displayedItems = missingImageOnly
    ? (data?.items ?? []).filter((p) => !p.image_path)
    : undefined;

  // A preview is a snapshot of one concrete bulk operation; any input change
  // (action, value, scope, filters, page or selection) invalidates it.
  useEffect(() => {
    setBulkPreview(null);
  }, [
    q,
    category,
    archived,
    outOfStock,
    minPrice,
    maxPrice,
    discountedOnly,
    minDiscount,
    maxDiscount,
    page,
    limit,
  ]);

  useEffect(() => {
    setBulkPreview(null);
  }, [selectedIds]);

  function notifyCatalogChanged(): void {
    window.dispatchEvent(new CustomEvent('cm-catalog-changed'));
  }

  function changeBulkAction(value: string): void {
    setBulkAction(value);
    setBulkPreview(null);
  }

  function changeBulkValue(value: string): void {
    setBulkValue(value);
    setBulkPreview(null);
  }

  function changeBulkScope(value: 'page' | 'all' | 'selection'): void {
    setBulkScope(value);
    setBulkPreview(null);
  }

  function resolveBulkValue(
    action: string
  ): { ok: true; value: number | boolean | string } | { ok: false; message: string } {
    if (action === 'set_stock') {
      return { ok: true, value: bulkValue === 'true' };
    }
    if (action === 'set_category') {
      const trimmed = bulkValue.trim();
      if (!trimmed) return { ok: false, message: 'Elige una categoría de destino.' };
      return { ok: true, value: trimmed };
    }
    if (bulkValue.trim() === '') {
      return { ok: false, message: 'Ingresa un valor para la acción masiva.' };
    }
    const numeric = Number(bulkValue);
    if (!Number.isFinite(numeric)) {
      return { ok: false, message: 'Ingresa un valor numérico válido.' };
    }
    if (action === 'set_discount_percent' && (numeric < 0 || numeric > 100)) {
      return { ok: false, message: 'El porcentaje de descuento debe estar entre 0 y 100.' };
    }
    if (action === 'set_discount_fixed' && numeric < 0) {
      return { ok: false, message: 'El descuento fijo no puede ser negativo.' };
    }
    if (action === 'set_price_delta_percent' && numeric < -99) {
      return { ok: false, message: 'La variación de precio no puede ser menor que -99%.' };
    }
    return { ok: true, value: numeric };
  }

  // Plan 091: export the current filtered view as JSON or CSV.
  function handleExport(kind: 'json' | 'csv'): void {
    if (!data) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'json') {
      void client
        .exportJson()
        .then((catalog) => {
          const blob = new Blob([JSON.stringify(catalog, null, 2)], {
            type: 'application/json',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `productos-${stamp}.json`;
          a.click();
          URL.revokeObjectURL(url);
          setFeedback('Export JSON descargado ✓');
        })
        // Plan 177: mirror the CSV branch — a failed export must surface,
        // never vanish as an unhandled rejection.
        .catch((err) => setOpError((err as Error).message));
    } else {
      void client
        .exportCsv({
          q: q || undefined,
          category: category || undefined,
          archived: archived === 'true' ? 'true' : archived === 'false' ? 'false' : undefined,
          out_of_stock:
            outOfStock === 'true' ? 'true' : outOfStock === 'false' ? 'false' : undefined,
          // Plan 221: price filters reach the export like every other filter
          // — previously an operator filtered by price and the CSV silently
          // ignored it (names follow the list query variables in the hook).
          min_price: minPrice || undefined,
          max_price: maxPrice || undefined,
          discounted_only: discountedOnly === 'true' ? 'true' : undefined,
          min_discount: minDiscount || undefined,
          max_discount: maxDiscount || undefined,
        })
        .then(async (res) => {
          if (!res.ok) throw new Error(`Export falló (${res.status})`);
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `productos-${stamp}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          setFeedback('Export CSV descargado ✓');
        })
        .catch((err) => setOpError((err as Error).message));
    }
  }

  function handleSort(field: string): void {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  }

  async function handleSave(changes: Record<string, unknown>): Promise<void> {
    if (!editing) return;
    await client.updateProduct(editing.id!, editing.rev, changes);
    setEditing(null);
    setSelected(null);
    setFeedback('Producto actualizado ✓');
    notifyCatalogChanged();
    await reload();
  }

  async function handleCreate(form: Record<string, unknown>): Promise<void> {
    await client.createProduct({
      name: String(form.name ?? ''),
      price: Number(form.price ?? 0),
      description: String(form.description ?? ''),
      discount: Number(form.discount ?? 0),
      stock: Boolean(form.stock),
      category: String(form.category ?? ''),
      image_path: String(form.image_path ?? ''),
      image_avif_path: String(form.image_avif_path ?? ''),
    });
    setCreating(false);
    setFeedback('Producto creado ✓');
    notifyCatalogChanged();
    await reload();
  }

  function handleDuplicate(product: ProductResponse): void {
    setDuplicateTarget(product);
  }

  async function handleDuplicateConfirm(name: string): Promise<void> {
    const product = duplicateTarget;
    if (!product) return;
    await client.createProduct({
      name,
      price: product.price,
      description: product.description ?? '',
      discount: product.discount ?? 0,
      stock: Boolean(product.stock),
      category: product.category ?? '',
      image_path: product.image_path ?? '',
      image_avif_path: product.image_avif_path ?? '',
    });
    setDuplicateTarget(null);
    setFeedback(`Duplicado creado: ${name} ✓`);
    notifyCatalogChanged();
    await reload();
  }

  // Fix (verificación 2026-08-13): a stale revision (another edit/sync
  // bumped the product) made purge/archive/restore fail with a 409 that the
  // operator could miss — the product simply stayed. Reload and retry once
  // with the fresh revision (the operator's intent is explicit).
  async function withFreshRev(
    id: string,
    op: (freshRev: number) => Promise<unknown>
  ): Promise<boolean> {
    try {
      await op(data?.items.find((p) => p.id === id)?.rev ?? 0);
      return true;
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        // The stale row's rev no longer matches — refetch the product
        // directly (the list closure is stale until re-render) and retry
        // once with the fresh revision. The operator's intent is explicit.
        let fresh: ProductResponse | null = null;
        try {
          fresh = await client.getProduct(id);
        } catch {
          // The product is gone (e.g. purged elsewhere) — the view is fresh.
        }
        if (!fresh) {
          setOpError('El producto cambió; la lista se recargó.');
          await reload();
          return false;
        }
        await op(fresh.rev);
        await reload();
        return true;
      }
      throw err;
    }
  }

  function handleArchive(id: string, _rev?: number): void {
    const product = data?.items.find((p) => p.id === id);
    if (product) setProductConfirm({ kind: 'archive', product });
  }

  function handleRestore(id: string, _rev?: number): void {
    const product = data?.items.find((p) => p.id === id);
    if (product) setProductConfirm({ kind: 'restore', product });
  }

  function handlePurge(id: string, _rev?: number): void {
    const product = data?.items.find((p) => p.id === id);
    if (product) setProductConfirm({ kind: 'purge', product });
  }

  async function executeArchive(product: ProductResponse): Promise<void> {
    const ok = await withFreshRev(product.id!, (freshRev) =>
      client.updateProduct(product.id!, freshRev, { is_archived: true })
    );
    if (!ok) return;
    setSelected(null);
    setFeedback('Producto archivado ✓');
    notifyCatalogChanged();
    await reload();
  }

  async function executeRestore(product: ProductResponse): Promise<void> {
    const ok = await withFreshRev(product.id!, (freshRev) =>
      client.updateProduct(product.id!, freshRev, { is_archived: false })
    );
    if (!ok) return;
    setSelected(null);
    setFeedback('Producto restaurado ✓');
    notifyCatalogChanged();
    await reload();
  }

  async function executePurge(product: ProductResponse): Promise<void> {
    const ok = await withFreshRev(product.id!, (freshRev) =>
      client.deleteProduct(product.id!, freshRev)
    );
    if (!ok) return;
    setSelected(null);
    setFeedback('Producto eliminado definitivamente ✓');
    notifyCatalogChanged();
    await reload();
  }

  async function handleConfirmAction(): Promise<void> {
    if (!productConfirm) return;
    setConfirmBusy(true);
    try {
      if (productConfirm.kind === 'archive') await executeArchive(productConfirm.product);
      else if (productConfirm.kind === 'restore') await executeRestore(productConfirm.product);
      else await executePurge(productConfirm.product);
    } catch (err) {
      setOpError((err as Error).message);
    } finally {
      setConfirmBusy(false);
      setProductConfirm(null);
    }
  }

  async function handleInlineSave(
    id: string,
    rev: number,
    field: 'price' | 'discount' | 'stock',
    value: number | boolean
  ): Promise<void> {
    try {
      await client.updateProduct(id, rev, { [field]: value });
      setFeedback(
        field === 'stock'
          ? 'Stock actualizado ✓'
          : field === 'price'
            ? 'Precio actualizado ✓'
            : 'Descuento actualizado ✓'
      );
      notifyCatalogChanged();
      await reload();
    } catch (err) {
      setOpError((err as Error).message);
      await reload();
    }
  }

  async function handleBulkPreview(): Promise<void> {
    if (!data) return;
    const ids =
      bulkScope === 'selection'
        ? [...selectedIds]
        : data.items.filter((p) => p.id).map((p) => p.id!);
    if (ids.length === 0) {
      setOpError('No hay productos en el ámbito seleccionado.');
      return;
    }
    const resolved = resolveBulkValue(bulkAction);
    if (!resolved.ok) {
      setOpError(resolved.message);
      return;
    }
    try {
      const val = resolved.value;
      const result = await client.bulkPreview(
        bulkAction,
        val,
        ids,
        bulkScope === 'all' ? { scope: 'all', filters } : undefined
      );
      setBulkPreview(result.changes);
      setFeedback(`Vista previa: ${result.changes.length} cambios`);
    } catch (err) {
      setOpError((err as Error).message);
    }
  }

  function handleBulkApply(): void {
    if (!data) return;
    const ids =
      bulkScope === 'selection'
        ? [...selectedIds]
        : data.items.filter((p) => p.id).map((p) => p.id!);
    if (ids.length === 0) {
      setOpError('No hay productos en el ámbito seleccionado.');
      return;
    }
    const resolved = resolveBulkValue(bulkAction);
    if (!resolved.ok) {
      setOpError(resolved.message);
      return;
    }
    const scope = bulkScope;
    setBulkConfirm({
      action: bulkAction,
      value: resolved.value,
      ids,
      scope,
      count: scope === 'all' ? data.total : ids.length,
    });
  }

  async function confirmBulkApply(): Promise<void> {
    if (!bulkConfirm) return;
    const { action, value, ids, scope } = bulkConfirm;
    setBulkApplying(true);
    try {
      const result = await client.bulkApply(
        action,
        value,
        ids,
        scope === 'all' ? { scope: 'all', filters } : undefined
      );

      // Plan 088: the undo entry is recorded ONLY after a successful apply.
      // Plan 174: the server's changes array carries the exact old values of
      // every mutated product — the honest snapshot for EVERY scope, not just
      // scope=all. data.items (current page only) is never used: it silently
      // drops cross-page selections and may already be stale.
      const affectedIds = result.changes.map((c) => c.product_id);
      const entry = buildUndoEntry({
        action,
        value,
        productIds: affectedIds,
        products: [],
        preview: result.changes,
      });
      undoStack.current.push(entry);
      redoStack.current = [];
      saveStack('cm-undo-stack', undoStack.current);
      saveStack('cm-redo-stack', redoStack.current);

      setBulkPreview(null);
      if (scope === 'selection') setSelectedIds(new Set());
      setFeedback(`Aplicado: ${result.changed} productos modificados ✓`);
      notifyCatalogChanged();
      await reload();
      setBulkConfirm(null);
    } catch (err) {
      setOpError((err as Error).message);
      setBulkConfirm(null);
    } finally {
      setBulkApplying(false);
    }
  }

  function bulkActionDescription(state: BulkConfirmState): string {
    const label = BULK_ACTION_LABEL[state.action] ?? state.action;
    if (state.action === 'set_stock') {
      return `${label}: ${formatBulkValue('stock', state.value)}`;
    }
    if (state.action === 'set_category') {
      return `${label}: ${formatBulkValue('category', state.value, categoryLabels)}`;
    }
    if (state.action === 'set_discount_fixed') {
      return `${label}: ${formatBulkValue('discount', state.value)}`;
    }
    if (state.action === 'set_discount_percent') return `${label}: ${state.value}%`;
    if (state.action === 'set_price_delta_percent') {
      const n = Number(state.value);
      return `${label}: ${n >= 0 ? '+' : ''}${state.value}%`;
    }
    return `${label}: ${String(state.value)}`;
  }

  function bulkScopeDescription(state: BulkConfirmState): string {
    if (state.scope === 'selection') {
      return `Se aplicará sólo a los ${state.count} productos seleccionados.`;
    }
    if (state.scope === 'all') {
      return `Se aplicará a los ${state.count} productos que coinciden con los filtros actuales (todas las páginas).`;
    }
    return `Se aplicará a los ${state.count} productos visibles en esta página.`;
  }

  async function handleRedo(): Promise<void> {
    try {
      // Plan 099: the entry moves stacks only after the operation succeeds —
      // a failed redo must stay in the redo stack for retry.
      await moveEntryOnSuccess(redoStack, undoStack, async (entry) => {
        // Plan 097: redo re-applies the original bulk action to the recorded
        // product ids with fresh revisions.
        const result = await client.bulkApply(entry.action, entry.value, entry.product_ids);
        setBulkPreview(null);
        setFeedback(`Rehecho: ${result.changed} productos modificados ✓`);
        await reload();
      });
      saveStack('cm-undo-stack', undoStack.current);
      saveStack('cm-redo-stack', redoStack.current);
    } catch (err) {
      saveStack('cm-undo-stack', undoStack.current);
      saveStack('cm-redo-stack', redoStack.current);
      setOpError((err as Error).message);
    }
  }

  async function handleReorder(): Promise<void> {
    if (!data || !canReorder) return;
    // Plan 173: ensure the FULL filtered view even when the UI clamp keeps
    // rows off-screen — page through the same filters (the server sorts by
    // `order`, so page order is global order). Never reorder a partial view,
    // and never raise the 500-row render cap for this.
    let ids = data.items.filter((p) => p.id).map((p) => p.id!);
    if (data.total > data.items.length) {
      ids = await fetchAllProductIds(client, { ...filters });
    }
    if (ids.length === 0) return;
    try {
      await reorderWithFullCatalog(client, ids);
      setFeedback('Productos reordenados ✓');
      await reload();
    } catch (err) {
      setOpError((err as Error).message);
    }
  }

  async function handleUndo(): Promise<void> {
    try {
      // Plan 099: the entry moves stacks only after the operation succeeds —
      // a failed undo (404/409/network) must stay in the undo stack for
      // retry; re-applying the action from the redo stack would be the
      // OPPOSITE of what the operator asked for.
      await moveEntryOnSuccess(undoStack, redoStack, async (entry) => {
        // Fetch fresh revisions right before undoing — data.items may already
        // be stale (a prior undo item in this same entry, or the apply).
        // Plan 174: one purged product must not block undoing the rest.
        const settled = await Promise.allSettled(
          entry.perProductOldValues.map(async (item) => {
            const product = await client.getProduct(item.product_id);
            return { id: item.product_id, rev: product.rev ?? 0 };
          })
        );
        const currentProducts = settled
          .filter(
            (r): r is PromiseFulfilledResult<{ id: string; rev: number }> =>
              r.status === 'fulfilled'
          )
          .map((r) => r.value);
        const actions = computeUndoActions(entry, currentProducts);
        if (actions.length === 0) {
          // Nothing restorable (products were purged since) — report instead
          // of hitting batch-update's non-empty guard with a confusing 400.
          setFeedback('Nada que deshacer: los productos ya no existen');
          await reload();
          return;
        }
        // Plan 121: one batch call = one catalog write (was N sequential
        // full-catalog rewrites). All-or-nothing with a single rev guard.
        await client.batchUpdateProducts(actions);
        setFeedback('Operación deshecha ✓');
        await reload();
      });
      saveStack('cm-undo-stack', undoStack.current);
      saveStack('cm-redo-stack', redoStack.current);
    } catch (err) {
      saveStack('cm-undo-stack', undoStack.current);
      saveStack('cm-redo-stack', redoStack.current);
      setOpError((err as Error).message);
    }
  }

  function handleDragStart(e: React.DragEvent<HTMLTableRowElement>, index: number): void {
    dragIndex.current = index;
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleDragOver(e: React.DragEvent<HTMLTableRowElement>): void {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }

  function handleDrop(e: React.DragEvent<HTMLTableRowElement>, dropIndex: number): void {
    e.preventDefault();
    if (!canReorder || !data) return;
    // Plan 173: positional drag-and-drop is only meaningful with every row
    // rendered — a clamped/paged view cannot express the move. Use the
    // reorder button (which pages through) instead.
    if (data.total > data.items.length) return;
    if (dragIndex.current === null || dragIndex.current === dropIndex) return;

    const items = [...data.items];
    const [draggedItem] = items.splice(dragIndex.current, 1);
    items.splice(dropIndex, 0, draggedItem);
    dragIndex.current = null;

    // Plan 094: no optimistic splice (the hook owns data) — the reorder API
    // is localhost-fast; reload reflects the new order.
    const ids = items.filter((p) => p.id).map((p) => p.id!);
    void reorderWithFullCatalog(client, ids)
      .then(() => {
        setFeedback('Productos reordenados ✓');
        void reload();
      })
      .catch((err) => {
        setOpError((err as Error).message);
        void reload();
      });
  }

  if (loadError && !data) {
    return (
      <main role="main" aria-label="Productos">
        <div className="cm-page-header">
          <div className="cm-page-header__title">
            <h1>Productos</h1>
            <span className="cm-page-header__subtitle">
              No se pudo cargar el catálogo desde el servidor.
            </span>
          </div>
        </div>
        <section className="cm-section" aria-label="Error de carga">
          <div role="alert" className="cm-feedback cm-feedback--error">
            <span className="cm-feedback__content">
              <span>{loadError}</span>
            </span>
          </div>
          <button type="button" className="btn--primary" onClick={() => reload()}>
            Reintentar
          </button>
        </section>
      </main>
    );
  }

  const mobileToolsExpanded =
    mobileToolsOpen || selectedIds.size > 0 || Boolean(bulkPreview && bulkPreview.length > 0);

  return (
    <main role="main" aria-label="Productos">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Productos{data ? ` (${data.total})` : ''}</h1>
          <span className="cm-page-header__subtitle">
            Catálogo autoritativo · doble clic en precio o descuento para editar en línea
          </span>
        </div>
        <div className="cm-page-header__actions">
          <button
            type="button"
            className="btn--primary"
            onClick={() => setCreating(true)}
            aria-label="+ Nuevo"
          >
            <Icon name="plus" size={15} />
            <span>Nuevo</span>
          </button>
        </div>
      </div>

      <CatalogKpiStrip
        metrics={kpiSnapshot}
        inStockActive={outOfStock === 'false'}
        outOfStockActive={outOfStock === 'true'}
        discountedActive={discountedOnly === 'true'}
        missingImageActive={missingImageOnly}
        onShowAll={() => {
          setMissingImageOnly(false);
          clearFilters();
        }}
        onToggleInStock={() => {
          setMissingImageOnly(false);
          setFilterParam('out_of_stock', outOfStock === 'false' ? '' : 'false');
        }}
        onToggleOutOfStock={() => {
          setMissingImageOnly(false);
          setFilterParam('out_of_stock', outOfStock === 'true' ? '' : 'true');
        }}
        onToggleDiscounted={() => {
          setMissingImageOnly(false);
          setFilterParam('discounted_only', discountedOnly === 'true' ? '' : 'true');
        }}
        onToggleMissingImage={() => setMissingImageOnly((v) => !v)}
      />

      {/* Feedback */}
      {opError && (
        <Feedback kind="error" onDismiss={() => setOpError(null)}>
          {opError}
        </Feedback>
      )}
      {feedback && (
        <Feedback kind="success" onDismiss={() => setFeedback(null)}>
          {feedback}
        </Feedback>
      )}
      {loadError && data && (
        <div role="alert" className="cm-feedback cm-feedback--error">
          <span className="cm-feedback__content">
            <span>No se pudo actualizar la lista: {loadError}</span>
          </span>
          <button type="button" className="btn--sm" onClick={() => reload()}>
            Reintentar
          </button>
        </div>
      )}

      <FilterBar
        q={q}
        category={category}
        archived={archived}
        outOfStock={outOfStock}
        minPrice={minPrice}
        maxPrice={maxPrice}
        discountedOnly={discountedOnly}
        minDiscount={minDiscount}
        maxDiscount={maxDiscount}
        categories={categories}
        activeFilterCount={activeFilterCount + (missingImageOnly ? 1 : 0)}
        setFilterParam={setFilterParam}
        clearFilters={() => {
          setMissingImageOnly(false);
          clearFilters();
        }}
        onExport={handleExport}
        setFeedback={setFeedback}
        viewMode={viewMode}
        setViewMode={setViewMode}
        mobileToolsOpen={mobileToolsExpanded}
        onToggleMobileTools={() => setMobileToolsOpen((v) => !v)}
      />

      <BulkOpsBar
        data={data}
        categories={categories}
        bulkAction={bulkAction}
        setBulkAction={changeBulkAction}
        bulkValue={bulkValue}
        setBulkValue={changeBulkValue}
        bulkScope={bulkScope}
        setBulkScope={changeBulkScope}
        bulkPreview={bulkPreview}
        canReorder={canReorder}
        undoCount={undoStack.current.length}
        redoCount={redoStack.current.length}
        selectionCount={selectedIds.size}
        mobileToolsOpen={mobileToolsExpanded}
        onPreview={handleBulkPreview}
        onApply={handleBulkApply}
        onReorder={handleReorder}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      {/* Plan 088: visible pagination scope */}
      {data && data.total > 0 && (
        <div className="cm-scope-strip">
          <span>
            Mostrando {pageStart}–{pageEnd} de {data.total}
            {missingImageOnly && displayedItems
              ? ` · ${displayedItems.length} sin imagen en esta vista`
              : ''}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
            <label className="cm-filter-field">
              <span>Mostrar:</span>
              <select
                value={String(limit) === String(Math.min(data.total, 500)) ? 'all' : String(limit)}
                onChange={(e) => {
                  const v = e.target.value;
                  const nextLimit = v === 'all' ? String(Math.min(data.total, 500)) : v;
                  setFilterParam('limit', nextLimit);
                }}
                aria-label="Tamaño de página"
              >
                <option value="50">50</option>
                <option value="100">100</option>
                <option value="all">Todos ({data.total})</option>
              </select>
            </label>
            {data.total > data.items.length && (
              <button type="button" className="btn--sm" onClick={() => setFilterParam('page', '1')}>
                Primera página
              </button>
            )}
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div aria-live="polite">
          <TableSkeleton rows={6} label="Cargando…" />
        </div>
      )}

      {/* Empty */}
      {!loading &&
        data &&
        (displayedItems ? displayedItems.length === 0 : data.items.length === 0) && (
          <EmptyState
            icon="package"
            title="No se encontraron productos."
            description={
              activeFilterCount > 0 || missingImageOnly
                ? 'Ajusta o limpia los filtros activos para ver más productos del catálogo.'
                : 'Aún no hay productos registrados en este catálogo.'
            }
            action={
              activeFilterCount > 0 || missingImageOnly ? (
                <button
                  type="button"
                  onClick={() => {
                    setMissingImageOnly(false);
                    clearFilters();
                  }}
                >
                  Restablecer búsqueda
                </button>
              ) : (
                <button type="button" className="btn--primary" onClick={() => setCreating(true)}>
                  <Icon name="plus" size={14} />
                  <span>Crear primer producto</span>
                </button>
              )
            }
          />
        )}

      <ProductList
        data={data}
        itemsOverride={displayedItems}
        categoryLabels={categoryLabels}
        viewMode={viewMode}
        sortField={sortField}
        sortDir={sortDir}
        onSort={handleSort}
        canReorder={canReorder}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        selected={selected}
        selectedIds={selectedIds}
        onToggleSelect={(id, checked) => {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (checked) next.add(id);
            else next.delete(id);
            return next;
          });
        }}
        onSelectPage={(checked) => {
          setSelectedIds(
            checked ? new Set((data?.items ?? []).filter((p) => p.id).map((p) => p.id!)) : new Set()
          );
        }}
        onSelect={setSelected}
        onEdit={(p) => {
          setSelected(null);
          setEditing(p);
        }}
        onDuplicate={handleDuplicate}
        onArchive={handleArchive}
        onRestore={handleRestore}
        onPurge={handlePurge}
        onInlineSave={handleInlineSave}
        onClearPreview={() => setBulkPreview(null)}
      />

      {/* Plan 088: pagination controls */}
      {data && data.total > data.items.length && (
        <div className="cm-pagination">
          <button
            type="button"
            onClick={() => setFilterParam('page', String(page - 1))}
            disabled={page <= 1}
            aria-label="← Anterior"
          >
            <Icon name="chevron-left" size={14} />
            <span>Anterior</span>
          </button>
          <span className="cm-field__hint">
            Página {page} de {Math.max(1, Math.ceil(data.total / data.limit))}
          </span>
          <button
            type="button"
            onClick={() => setFilterParam('page', String(page + 1))}
            disabled={pageEnd >= data.total}
            aria-label="Siguiente →"
          >
            <span>Siguiente</span>
            <Icon name="chevron-right" size={14} />
          </button>
        </div>
      )}

      <ProductInspector
        selected={selected}
        categoryLabel={
          selected?.category
            ? (categoryLabels.get(selected.category) ?? selected.category)
            : undefined
        }
        onEdit={(p) => {
          setSelected(null);
          setEditing(p);
        }}
        onClose={() => setSelected(null)}
      />

      <Suspense fallback={<ProductFormPending />}>
        {editing && (
          <ProductForm product={editing} onSave={handleSave} onCancel={() => setEditing(null)} />
        )}

        {/* Create form */}
        {creating && <ProductForm onSave={handleCreate} onCancel={() => setCreating(false)} />}
      </Suspense>

      {duplicateTarget && (
        <DuplicateProductModal
          product={duplicateTarget}
          onCancel={() => setDuplicateTarget(null)}
          onConfirm={handleDuplicateConfirm}
        />
      )}

      {productConfirm && (
        <ConfirmProductActionModal
          title={
            productConfirm.kind === 'archive'
              ? 'Archivar producto'
              : productConfirm.kind === 'restore'
                ? 'Restaurar producto'
                : 'Eliminar definitivamente'
          }
          confirmLabel={
            productConfirm.kind === 'archive'
              ? 'Archivar producto'
              : productConfirm.kind === 'restore'
                ? 'Restaurar producto'
                : 'Eliminar definitivamente'
          }
          tone={productConfirm.kind === 'purge' ? 'danger' : 'primary'}
          busy={confirmBusy}
          onCancel={() => {
            if (!confirmBusy) setProductConfirm(null);
          }}
          onConfirm={() => void handleConfirmAction()}
        >
          {productConfirm.kind === 'archive' && (
            <>
              <p>
                ¿Archivar <strong>{productConfirm.product.name}</strong>?
              </p>
              <p className="cm-field__hint">
                Dejará de mostrarse en la tienda y en la lista principal. Puedes restaurarlo desde
                el filtro de archivados.
              </p>
            </>
          )}
          {productConfirm.kind === 'restore' && (
            <>
              <p>
                ¿Restaurar <strong>{productConfirm.product.name}</strong>?
              </p>
              <p className="cm-field__hint">
                Volverá a mostrarse en la tienda y en la lista de productos activos.
              </p>
            </>
          )}
          {productConfirm.kind === 'purge' && (
            <>
              <p>
                ¿Eliminar definitivamente <strong>{productConfirm.product.name}</strong>?
              </p>
              <p className="cm-field__hint">
                Esta acción no se puede deshacer. El producto se borrará del catálogo de forma
                permanente.
              </p>
            </>
          )}
        </ConfirmProductActionModal>
      )}

      {bulkConfirm && (
        <ConfirmProductActionModal
          title="Confirmar aplicación masiva"
          confirmLabel="Aplicar cambios"
          busy={bulkApplying}
          onCancel={() => {
            if (!bulkApplying) setBulkConfirm(null);
          }}
          onConfirm={() => void confirmBulkApply()}
        >
          <p>
            Se aplicará <strong>{bulkActionDescription(bulkConfirm)}</strong>.
          </p>
          <p className="cm-field__hint">{bulkScopeDescription(bulkConfirm)}</p>
          {bulkPreview && bulkPreview.length > 0 && (
            <p className="cm-field__hint">
              La vista previa muestra {bulkPreview.length} cambio
              {bulkPreview.length === 1 ? '' : 's'}.
            </p>
          )}
        </ConfirmProductActionModal>
      )}
    </main>
  );
}
