import React, { useRef, useState } from 'react';
import { ContentManagerClient, ApiRequestError } from '../../api/client.ts';
import type { CategoryResponse } from '../../api/client.ts';
import type {
  CategoryRecord,
  NavGroupRecord,
  Subcategory,
} from '../../../shared/schemas/category.ts';
import { foldAccents } from '../../../shared/text.ts';
import { useResource } from '../hooks/useResource.ts';
import { useFeedback } from '../hooks/useFeedback.ts';
import { Badge } from '../ui/Badge.tsx';
import { Drawer } from '../ui/Drawer.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Modal } from '../ui/Modal.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';
import {
  buildCategoryUndoEntry,
  loadStack,
  saveStack,
  moveEntryOnSuccess,
  CATEGORY_UNDO_KEY,
  CATEGORY_REDO_KEY,
  type CategoryUndoEntry,
} from './categoryUndo.ts';

const client = new ContentManagerClient();

function categoryName(category: Pick<CategoryRecord, 'id' | 'display_name'>): string {
  return category.display_name?.default?.trim() || category.id;
}

function groupName(group: Pick<NavGroupRecord, 'id' | 'display_name'>): string {
  return group.display_name?.default?.trim() || group.id;
}

function slugify(value: string): string {
  return foldAccents(value.toLowerCase())
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeSearch(value: string): string {
  return foldAccents(value.toLowerCase());
}

function sortCategories(categories: CategoryRecord[]): CategoryRecord[] {
  return [...categories].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

function sortSubcategories(subcategories: Subcategory[]): Subcategory[] {
  return [...subcategories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function sortGroups(groups: NavGroupRecord[]): NavGroupRecord[] {
  return [...groups].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

type CategoryDrawerState = { mode: 'create' } | { mode: 'edit'; category: CategoryRecord };
type GroupDrawerState = { mode: 'create' } | { mode: 'edit'; group: NavGroupRecord };
type SubFormState =
  | { mode: 'create'; categoryId: string }
  | { mode: 'edit'; categoryId: string; subcategory: Subcategory };

interface CategoryFormValues {
  id: string;
  display_name: string;
  key: string;
  slug: string;
  nav_group: string;
  description: string;
  sort_order: number;
  active: boolean;
}

interface GroupFormValues {
  id: string;
  display_name: string;
  sort_order: number;
  active: boolean;
}

interface SubcategoryFormValues {
  id: string;
  title: string;
  product_key: string;
  slug: string;
  description: string;
  order: number;
  enabled: boolean;
}

export function CategoriesPage(): React.ReactElement {
  // Plan 254: the categories read (data/loading/error plus every refresh)
  // comes from useResource, and action notices come from useFeedback.
  // Plan 317 rebuilds the page around the Cuaderno de Despacho design
  // system while preserving the undo/redo stacks in sessionStorage.
  const page = useResource<CategoryResponse>(() => client.getCategories(), []);
  const { feedback, notify, clear } = useFeedback();
  const [, setStackVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const [categoryDrawer, setCategoryDrawer] = useState<CategoryDrawerState | null>(null);
  const [groupDrawer, setGroupDrawer] = useState<GroupDrawerState | null>(null);
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<CategoryRecord | null>(null);
  const [deleteGroupTarget, setDeleteGroupTarget] = useState<NavGroupRecord | null>(null);
  const [deleteSubTarget, setDeleteSubTarget] = useState<{
    categoryId: string;
    categoryName: string;
    subcategory: Subcategory;
  } | null>(null);
  const [subForm, setSubForm] = useState<SubFormState | null>(null);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryStatus, setCategoryStatus] = useState('all');

  const undoStack = useRef<CategoryUndoEntry[]>(loadStack(CATEGORY_UNDO_KEY));
  const redoStack = useRef<CategoryUndoEntry[]>(loadStack(CATEGORY_REDO_KEY));

  function categoryRecordById(id: string): CategoryRecord | undefined {
    return page.data?.categories?.find((c) => c.id === id) ?? undefined;
  }

  function syncStackState(): void {
    saveStack(CATEGORY_UNDO_KEY, undoStack.current);
    saveStack(CATEGORY_REDO_KEY, redoStack.current);
    setStackVersion((v) => v + 1);
  }

  async function mutationErrorInfo(err: unknown): Promise<string> {
    if (err instanceof ApiRequestError && err.status === 409) {
      await page.reload();
      return 'La categoría cambió; recarga y reintenta';
    }
    return err instanceof Error ? err.message : String(err);
  }

  async function handleMutationError(err: unknown): Promise<void> {
    notify('error', await mutationErrorInfo(err));
  }

  async function handleInlineMutationError(err: unknown): Promise<void> {
    setDialogError(await mutationErrorInfo(err));
  }

  function openCategoryDrawer(state: CategoryDrawerState): void {
    clear();
    setDialogError(null);
    setCategoryDrawer(state);
  }

  function closeCategoryDrawer(): void {
    setDialogError(null);
    setCategoryDrawer(null);
  }

  function openGroupDrawer(state: GroupDrawerState): void {
    clear();
    setDialogError(null);
    setGroupDrawer(state);
  }

  function closeGroupDrawer(): void {
    setDialogError(null);
    setGroupDrawer(null);
  }

  function openSubForm(state: SubFormState | null): void {
    clear();
    setDialogError(null);
    setSubForm(state);
  }

  function closeSubForm(): void {
    setDialogError(null);
    setSubForm(null);
  }

  async function handleUndoCategory(): Promise<void> {
    try {
      await moveEntryOnSuccess(undoStack, redoStack, async (entry) => {
        const baseRev = page.data?.rev ?? 0;
        if (entry.op === 'create') {
          await client.batchUpdateCategories(
            [{ type: 'delete', category: { id: entry.id } }],
            baseRev
          );
        } else if (entry.previous) {
          await client.batchUpdateCategories(
            [{ type: 'upsert', category: entry.previous }],
            baseRev
          );
        }
        notify('success', 'Operación de categoría deshecha ✓');
        await page.reload();
      });
      syncStackState();
    } catch (err) {
      syncStackState();
      if (err instanceof ApiRequestError && err.status === 409) {
        await page.reload();
        notify(
          'error',
          'No se pudo deshacer: la clave o el slug ya está en uso. La categoría cambió; recarga y reintenta'
        );
      } else {
        await handleMutationError(err);
      }
    }
  }

  async function handleRedoCategory(): Promise<void> {
    try {
      await moveEntryOnSuccess(redoStack, undoStack, async (entry) => {
        const baseRev = page.data?.rev ?? 0;
        if (entry.op === 'create') {
          const previous = entry.previous;
          if (previous) {
            await client.batchUpdateCategories([{ type: 'upsert', category: previous }], baseRev);
          }
        } else if (entry.op === 'delete') {
          await client.batchUpdateCategories(
            [{ type: 'delete', category: { id: entry.id } }],
            baseRev
          );
        } else if (entry.op === 'update') {
          // Plan 129: redo re-applies the post-update snapshot; legacy
          // entries (before the fix) fall back to `previous`.
          const record = entry.next ?? entry.previous;
          if (record) {
            await client.batchUpdateCategories([{ type: 'upsert', category: record }], baseRev);
          }
        }
        notify('success', 'Operación de categoría rehecha ✓');
        await page.reload();
      });
      syncStackState();
    } catch (err) {
      syncStackState();
      if (err instanceof ApiRequestError && err.status === 409) {
        await page.reload();
        notify(
          'error',
          'No se pudo rehacer: la clave o el slug ya está en uso. La categoría cambió; recarga y reintenta'
        );
      } else {
        await handleMutationError(err);
      }
    }
  }

  async function handleSaveCategory(values: CategoryFormValues): Promise<void> {
    setSaving(true);
    setDialogError(null);
    try {
      const rev = page.data?.rev ?? 0;
      if (categoryDrawer?.mode === 'edit') {
        const editing = categoryDrawer.category;
        const previousRecord = categoryRecordById(editing.id) ?? editing;
        const changes = {
          display_name: { default: values.display_name },
          slug: values.slug,
          nav_group: values.nav_group,
          description: values.description,
          sort_order: values.sort_order,
          active: values.active,
        };
        await client.updateCategory(editing.id, changes, rev);
        const nextRecord: CategoryRecord = {
          ...previousRecord,
          display_name: { default: values.display_name },
          slug: values.slug,
          description: values.description,
          sort_order: values.sort_order,
          active: values.active,
        };
        if (values.nav_group) nextRecord.nav_group = values.nav_group;
        else delete nextRecord.nav_group;
        undoStack.current.push(
          buildCategoryUndoEntry('update', editing.id, {
            previous: previousRecord,
            next: nextRecord,
          })
        );
        redoStack.current = [];
        syncStackState();
        setCategoryDrawer(null);
        notify('success', 'Categoría actualizada ✓');
      } else {
        const newId = values.id.trim();
        const payload = {
          id: newId,
          key: values.key.trim(),
          slug: values.slug.trim(),
          display_name: { default: values.display_name.trim() },
          nav_group: values.nav_group,
          description: values.description,
          sort_order: values.sort_order,
          active: values.active,
        };
        await client.createCategory(payload, rev);
        const createdRecord: CategoryRecord = {
          id: newId,
          key: payload.key,
          slug: payload.slug,
          display_name: payload.display_name,
          description: payload.description,
          sort_order: payload.sort_order,
          active: payload.active,
        };
        if (payload.nav_group) createdRecord.nav_group = payload.nav_group;
        undoStack.current.push(
          buildCategoryUndoEntry('create', newId, { previous: createdRecord })
        );
        redoStack.current = [];
        syncStackState();
        setCategoryDrawer(null);
        notify('success', 'Categoría creada ✓');
      }
      await page.reload();
    } catch (err) {
      await handleInlineMutationError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCategory(
    category: CategoryRecord,
    reassignTo?: string
  ): Promise<void> {
    const previousRecord = categoryRecordById(category.id) ?? category;
    try {
      await client.deleteCategory(category.id, page.data?.rev ?? 0, reassignTo);
      undoStack.current.push(
        buildCategoryUndoEntry('delete', category.id, {
          previous: previousRecord,
          reassignedTo: reassignTo,
        })
      );
      redoStack.current = [];
      syncStackState();
      const target = reassignTo
        ? page.data?.categories?.find((c) => c.id === reassignTo)
        : undefined;
      notify(
        'success',
        reassignTo
          ? `Categoría eliminada, productos reasignados a ${target ? categoryName(target) : reassignTo} ✓`
          : 'Categoría eliminada ✓'
      );
      setDeleteCategoryTarget(null);
      await page.reload();
    } catch (err) {
      setDeleteCategoryTarget(null);
      await handleMutationError(err);
    }
  }

  async function handleSaveGroup(values: GroupFormValues): Promise<void> {
    setSaving(true);
    setDialogError(null);
    try {
      const rev = page.data?.rev ?? 0;
      if (groupDrawer?.mode === 'edit') {
        await client.updateNavGroup(groupDrawer.group.id, rev, {
          display_name: { default: values.display_name },
          active: values.active,
          sort_order: values.sort_order,
        });
        setGroupDrawer(null);
        notify('success', 'Grupo actualizado ✓');
      } else {
        await client.createNavGroup(
          {
            id: values.id,
            display_name: { default: values.display_name },
            sort_order: values.sort_order,
            active: values.active,
          },
          rev
        );
        setGroupDrawer(null);
        notify('success', 'Grupo creado ✓');
      }
      await page.reload();
    } catch (err) {
      await handleInlineMutationError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGroup(group: NavGroupRecord): Promise<void> {
    try {
      await client.deleteNavGroup(group.id, page.data?.rev ?? 0);
      setDeleteGroupTarget(null);
      notify('success', 'Grupo eliminado ✓');
      await page.reload();
    } catch (err) {
      setDeleteGroupTarget(null);
      await handleMutationError(err);
    }
  }

  async function handleCreateSub(categoryId: string, values: SubcategoryFormValues): Promise<void> {
    setSaving(true);
    setDialogError(null);
    try {
      await client.createSubcategory(
        categoryId,
        {
          id: values.id,
          title: values.title,
          product_key: values.product_key,
          slug: values.slug,
          description: values.description,
          order: values.order,
          enabled: values.enabled,
        },
        page.data?.rev ?? 0
      );
      setSubForm(null);
      notify('success', 'Subcategoría creada ✓');
      await page.reload();
    } catch (err) {
      await handleInlineMutationError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateSub(
    categoryId: string,
    subId: string,
    values: SubcategoryFormValues
  ): Promise<void> {
    setSaving(true);
    setDialogError(null);
    try {
      // Plan 317: el PATCH nunca reenvía id (es inmutable en el servidor).
      const payload: Record<string, unknown> = {
        title: values.title,
        product_key: values.product_key,
        slug: values.slug,
        description: values.description,
        order: values.order,
        enabled: values.enabled,
      };
      await client.updateSubcategory(categoryId, subId, payload, page.data?.rev ?? 0);
      setSubForm(null);
      notify('success', 'Subcategoría actualizada ✓');
      await page.reload();
    } catch (err) {
      await handleInlineMutationError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSub(): Promise<void> {
    if (!deleteSubTarget) return;
    const target = deleteSubTarget;
    try {
      await client.deleteSubcategory(target.categoryId, target.subcategory.id, page.data?.rev ?? 0);
      setDeleteSubTarget(null);
      setSubForm((current) =>
        current?.categoryId === target.categoryId &&
        current.mode === 'edit' &&
        current.subcategory.id === target.subcategory.id
          ? null
          : current
      );
      notify('success', 'Subcategoría eliminada ✓');
      await page.reload();
    } catch (err) {
      setDeleteSubTarget(null);
      await handleMutationError(err);
    }
  }

  async function handleReorderCategories(index: number, direction: -1 | 1): Promise<void> {
    const ordered = sortCategories(page.data?.categories ?? []);
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const ids = ordered.map((c) => c.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await client.reorderCategories(ids, page.data?.rev ?? 0);
      notify('success', 'Categorías reordenadas ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleReorderSubcategories(
    categoryId: string,
    ordered: Subcategory[],
    index: number,
    direction: -1 | 1
  ): Promise<void> {
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const ids = ordered.map((s) => s.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await client.reorderSubcategories(categoryId, ids, page.data?.rev ?? 0);
      notify('success', 'Subcategorías reordenadas ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  function toggleExpand(catId: string): void {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return next;
    });
  }

  const groups = page.data?.nav_groups ?? [];
  const sortedGroups = sortGroups(groups);
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const allCategories = page.data?.categories ?? [];
  const sortedCategories = sortCategories(allCategories);
  const counts = page.data?.product_counts ?? {};

  const needle = normalizeSearch(categorySearch.trim());
  const filteredCategories = sortedCategories.filter((cat) => {
    if (categoryStatus === 'active' && cat.active === false) return false;
    if (categoryStatus === 'inactive' && cat.active !== false) return false;
    if (!needle) return true;
    const group = cat.nav_group ? groupById.get(cat.nav_group) : undefined;
    const haystack = [
      categoryName(cat),
      cat.id,
      cat.key,
      cat.slug,
      cat.description ?? '',
      cat.nav_group ?? '',
      group ? groupName(group) : '',
      ...(cat.subcategories ?? []).flatMap((sub) => [
        sub.title,
        sub.product_key,
        sub.slug,
        sub.description ?? '',
      ]),
    ];
    return haystack.some((value) => normalizeSearch(value).includes(needle));
  });

  const hasActiveFilters = needle.length > 0 || categoryStatus !== 'all';
  const canReorderCategories =
    !hasActiveFilters && filteredCategories.length === sortedCategories.length;
  const nextCategoryOrder =
    sortedCategories.reduce((max, c) => Math.max(max, c.sort_order ?? 0), -1) + 1;
  const nextGroupOrder = sortedGroups.reduce((max, g) => Math.max(max, g.sort_order ?? 0), -1) + 1;

  const loadError = page.error;
  const actionError = feedback?.kind === 'error' ? feedback.message : null;
  const statusMessage = feedback && feedback.kind !== 'error' ? feedback.message : null;

  return (
    <main role="main" aria-label="Categorías">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Categorías ({filteredCategories.length})</h1>
          <span className="cm-page-header__subtitle">
            Organiza las categorías, subcategorías y grupos de navegación del catálogo
          </span>
        </div>
        <div className="cm-page-header__actions">
          <button
            type="button"
            className="btn--sm btn--ghost"
            onClick={() => void handleUndoCategory()}
            disabled={undoStack.current.length === 0}
          >
            <Icon name="undo" size={14} />
            <span>↩ Deshacer categoría</span>
          </button>
          <button
            type="button"
            className="btn--sm btn--ghost"
            onClick={() => void handleRedoCategory()}
            disabled={redoStack.current.length === 0}
          >
            <Icon name="redo" size={14} />
            <span>↪ Rehacer categoría</span>
          </button>
        </div>
      </div>

      {loadError && page.data && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span className="cm-feedback__content">
            <Icon name="alert-triangle" size={15} />
            <span>{loadError}</span>
          </span>
          <span className="cm-row-actions">
            <button
              type="button"
              className="btn--sm"
              onClick={() => {
                clear();
                void page.reload();
              }}
            >
              Reintentar
            </button>
            <button
              type="button"
              className="cm-feedback__close"
              onClick={() => clear()}
              aria-label="Descartar aviso"
            >
              <Icon name="x" size={14} />
            </button>
          </span>
        </div>
      )}

      {actionError && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span className="cm-feedback__content">
            <Icon name="alert-triangle" size={15} />
            <span>{actionError}</span>
          </span>
          <span className="cm-row-actions">
            <button
              type="button"
              className="btn--sm"
              onClick={() => {
                clear();
                void page.reload();
              }}
            >
              Reintentar
            </button>
            <button
              type="button"
              className="cm-feedback__close"
              onClick={() => clear()}
              aria-label="Descartar aviso"
            >
              <Icon name="x" size={14} />
            </button>
          </span>
        </div>
      )}

      {statusMessage && (
        <div className="cm-feedback cm-feedback--success" role="status" aria-live="polite">
          <span className="cm-feedback__content">
            <Icon name="check" size={15} />
            <span>{statusMessage}</span>
          </span>
          <button
            type="button"
            className="cm-feedback__close"
            onClick={() => clear()}
            aria-label="Descartar aviso"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      <div className="cm-filter-bar">
        <div className="cm-filter-row">
          <label className="cm-filter-field cm-filter-field--search">
            <span className="cm-sr-only">Buscar categoría</span>
            <input
              type="search"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.currentTarget.value)}
              placeholder="Buscar por nombre, clave, slug o subcategoría…"
              aria-label="Buscar categoría"
            />
          </label>
          <label className="cm-filter-field">
            <span>Estado</span>
            <select
              value={categoryStatus}
              onChange={(e) => setCategoryStatus(e.currentTarget.value)}
              aria-label="Filtrar por estado"
            >
              <option value="all">Todas</option>
              <option value="active">Activas</option>
              <option value="inactive">Inactivas</option>
            </select>
          </label>
          <div className="cm-filter-actions">
            <button
              type="button"
              className="btn--sm"
              onClick={() => setExpandedCategories(new Set(allCategories.map((c) => c.id)))}
            >
              Expandir todo
            </button>
            <button
              type="button"
              className="btn--sm"
              onClick={() => setExpandedCategories(new Set())}
            >
              Colapsar todo
            </button>
          </div>
        </div>
      </div>

      {page.loading && !page.data ? (
        <TableSkeleton rows={5} label="Cargando categorías…" />
      ) : loadError && !page.data ? (
        <section aria-label="Categorías" className="cm-section">
          <div className="cm-feedback cm-feedback--error" role="alert">
            <span className="cm-feedback__content">
              <Icon name="alert-triangle" size={15} />
              <span>{loadError}</span>
            </span>
            <button
              type="button"
              className="btn--sm"
              onClick={() => {
                clear();
                void page.reload();
              }}
            >
              Reintentar
            </button>
          </div>
        </section>
      ) : (
        <>
          <section aria-label="Categorías" className="cm-section">
            <div className="cm-card__header">
              <div>
                <h2>Categorías</h2>
                <p className="cm-field__hint">
                  Cada categoría agrupa productos por su clave; las subcategorías afinan la
                  navegación.
                </p>
              </div>
              <button
                type="button"
                className="btn--sm btn--primary"
                onClick={() => openCategoryDrawer({ mode: 'create' })}
              >
                <Icon name="plus" size={14} />
                <span>+ Añadir</span>
              </button>
            </div>

            {filteredCategories.length === 0 ? (
              allCategories.length === 0 ? (
                <EmptyState
                  icon="layers"
                  title="No hay categorías"
                  description="Crea la primera categoría para organizar los productos del catálogo."
                  action={
                    <button
                      type="button"
                      className="btn--primary"
                      onClick={() => openCategoryDrawer({ mode: 'create' })}
                    >
                      <Icon name="plus" size={14} />
                      <span>Crear primera categoría</span>
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  icon="search"
                  title="Sin resultados"
                  description="Ninguna categoría coincide con la búsqueda o el filtro de estado."
                  action={
                    <button
                      type="button"
                      className="btn--sm"
                      onClick={() => {
                        setCategorySearch('');
                        setCategoryStatus('all');
                      }}
                    >
                      Limpiar filtros
                    </button>
                  }
                />
              )
            ) : (
              <div className="cm-table-wrap">
                <table className="cm-table" aria-label="Categorías">
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="cm-sr-only">Subcategorías</span>
                      </th>
                      <th scope="col">Nombre</th>
                      <th scope="col">Clave y slug</th>
                      <th scope="col">Grupo</th>
                      <th scope="col" className="is-num">
                        Productos
                      </th>
                      <th scope="col" className="is-num">
                        Orden
                      </th>
                      <th scope="col">Estado</th>
                      <th scope="col">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCategories.map((cat, index) => {
                      const isExpanded = expandedCategories.has(cat.id);
                      const group = cat.nav_group ? groupById.get(cat.nav_group) : undefined;
                      const subs = sortSubcategories(cat.subcategories ?? []);
                      const productCount = counts[cat.id] ?? 0;
                      return (
                        <React.Fragment key={cat.id}>
                          <tr>
                            <td>
                              <button
                                type="button"
                                className="btn--sm btn--ghost btn--icon"
                                onClick={() => toggleExpand(cat.id)}
                                aria-label={
                                  isExpanded ? 'Colapsar subcategorías' : 'Expandir subcategorías'
                                }
                                aria-expanded={isExpanded}
                              >
                                {isExpanded ? '▼' : '▶'}
                              </button>
                            </td>
                            <td>
                              <div className="cm-category-name">
                                <strong>{categoryName(cat)}</strong>
                                {cat.description && (
                                  <span className="cm-muted">{cat.description}</span>
                                )}
                              </div>
                            </td>
                            <td>
                              <div className="cm-category-name">
                                <code>{cat.key}</code>
                                <span className="cm-muted">{cat.slug}</span>
                              </div>
                            </td>
                            <td>{group ? groupName(group) : 'Sin grupo'}</td>
                            <td className="is-num">
                              {productCount > 0 ? (
                                <Badge tone="warning">{productCount}</Badge>
                              ) : (
                                productCount
                              )}
                            </td>
                            <td className="is-num">{cat.sort_order ?? 0}</td>
                            <td>
                              <Badge tone={cat.active !== false ? 'success' : 'neutral'}>
                                {cat.active !== false ? 'Activa' : 'Inactiva'}
                              </Badge>
                            </td>
                            <td>
                              <div className="cm-row-actions">
                                {canReorderCategories && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn--sm btn--ghost"
                                      onClick={() => void handleReorderCategories(index, -1)}
                                      disabled={index === 0}
                                      aria-label={`Subir ${categoryName(cat)}`}
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      className="btn--sm btn--ghost"
                                      onClick={() => void handleReorderCategories(index, 1)}
                                      disabled={index === filteredCategories.length - 1}
                                      aria-label={`Bajar ${categoryName(cat)}`}
                                    >
                                      ↓
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="btn--sm"
                                  onClick={() => {
                                    clear();
                                    setDialogError(null);
                                    openCategoryDrawer({ mode: 'edit', category: cat });
                                  }}
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  className="btn--sm btn--danger"
                                  onClick={() => {
                                    clear();
                                    setDeleteCategoryTarget(cat);
                                  }}
                                >
                                  Eliminar
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr>
                              <td colSpan={8} className="cm-category-detail">
                                <div className="cm-category-detail__inner">
                                  <div className="cm-card__header cm-category-detail__header">
                                    <h3 className="cm-subcategory-title">
                                      Subcategorías ({subs.length})
                                    </h3>
                                    {!(
                                      subForm &&
                                      subForm.categoryId === cat.id &&
                                      subForm.mode === 'create'
                                    ) && (
                                      <button
                                        type="button"
                                        className="btn--sm"
                                        onClick={() =>
                                          openSubForm({ mode: 'create', categoryId: cat.id })
                                        }
                                      >
                                        <Icon name="plus" size={13} />
                                        <span>+ Añadir subcategoría</span>
                                      </button>
                                    )}
                                  </div>

                                  {subForm && subForm.categoryId === cat.id && (
                                    <SubcategoryForm
                                      key={
                                        subForm.mode === 'edit'
                                          ? `edit-${subForm.subcategory.id}`
                                          : 'new'
                                      }
                                      initial={
                                        subForm.mode === 'edit' ? subForm.subcategory : undefined
                                      }
                                      defaultOrder={subs.length * 10}
                                      saving={saving}
                                      error={dialogError}
                                      onCancel={closeSubForm}
                                      onSave={(values) => {
                                        if (subForm.mode === 'edit') {
                                          void handleUpdateSub(
                                            cat.id,
                                            subForm.subcategory.id,
                                            values
                                          );
                                        } else {
                                          void handleCreateSub(cat.id, values);
                                        }
                                      }}
                                    />
                                  )}

                                  {subs.length > 0 ? (
                                    <ul
                                      className="cm-subcategory-list"
                                      aria-label={`Subcategorías de ${categoryName(cat)}`}
                                    >
                                      {subs.map((sub, subIndex) => (
                                        <li key={sub.id} className="cm-subcategory-item">
                                          <div className="cm-subcategory-item__main">
                                            <div>
                                              <strong>{sub.title || sub.id}</strong>{' '}
                                              {sub.description && (
                                                <span className="cm-muted">{sub.description}</span>
                                              )}
                                            </div>
                                            <div className="cm-subcategory-item__meta">
                                              <span>
                                                Clave de productos: <code>{sub.product_key}</code>
                                              </span>
                                              <span>
                                                Slug: <code>{sub.slug}</code>
                                              </span>
                                              <span>Orden: {sub.order ?? 0}</span>
                                              <Badge tone={sub.enabled ? 'success' : 'neutral'}>
                                                {sub.enabled ? 'Activa' : 'Inactiva'}
                                              </Badge>
                                            </div>
                                          </div>
                                          <div className="cm-row-actions">
                                            <button
                                              type="button"
                                              className="btn--sm btn--ghost"
                                              onClick={() =>
                                                void handleReorderSubcategories(
                                                  cat.id,
                                                  subs,
                                                  subIndex,
                                                  -1
                                                )
                                              }
                                              disabled={subIndex === 0}
                                              aria-label={`Subir ${sub.title}`}
                                            >
                                              ↑
                                            </button>
                                            <button
                                              type="button"
                                              className="btn--sm btn--ghost"
                                              onClick={() =>
                                                void handleReorderSubcategories(
                                                  cat.id,
                                                  subs,
                                                  subIndex,
                                                  1
                                                )
                                              }
                                              disabled={subIndex === subs.length - 1}
                                              aria-label={`Bajar ${sub.title}`}
                                            >
                                              ↓
                                            </button>
                                            <button
                                              type="button"
                                              className="btn--sm"
                                              onClick={() =>
                                                openSubForm({
                                                  mode: 'edit',
                                                  categoryId: cat.id,
                                                  subcategory: sub,
                                                })
                                              }
                                            >
                                              Editar
                                            </button>
                                            <button
                                              type="button"
                                              className="btn--sm btn--danger"
                                              onClick={() => {
                                                clear();
                                                setDeleteSubTarget({
                                                  categoryId: cat.id,
                                                  categoryName: categoryName(cat),
                                                  subcategory: sub,
                                                });
                                              }}
                                            >
                                              Eliminar
                                            </button>
                                          </div>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : (
                                    <p className="cm-muted">No hay subcategorías</p>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-label="Grupos de navegación" className="cm-section">
            <div className="cm-card__header">
              <div>
                <h2>Grupos ({groups.length})</h2>
                <p className="cm-field__hint">
                  Los grupos reúnen categorías en el menú del sitio. Un grupo con categorías no se
                  puede eliminar.
                </p>
              </div>
              <button
                type="button"
                className="btn--sm btn--primary"
                onClick={() => openGroupDrawer({ mode: 'create' })}
              >
                <Icon name="plus" size={14} />
                <span>+ Añadir</span>
              </button>
            </div>

            {sortedGroups.length === 0 ? (
              <p className="cm-muted">
                No hay grupos de navegación. Crea uno para ordenar las categorías en el menú.
              </p>
            ) : (
              <div className="cm-table-wrap">
                <table className="cm-table" aria-label="Grupos">
                  <thead>
                    <tr>
                      <th scope="col">Nombre</th>
                      <th scope="col" className="is-num">
                        Orden
                      </th>
                      <th scope="col" className="is-num">
                        Categorías
                      </th>
                      <th scope="col">Estado</th>
                      <th scope="col">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedGroups.map((group) => {
                      const usedBy = allCategories.filter((c) => c.nav_group === group.id);
                      return (
                        <tr key={group.id}>
                          <td>
                            <div className="cm-category-name">
                              <strong>{groupName(group)}</strong>
                              <span className="cm-muted">
                                <code>{group.id}</code>
                              </span>
                            </div>
                          </td>
                          <td className="is-num">{group.sort_order ?? 0}</td>
                          <td className="is-num">{usedBy.length}</td>
                          <td>
                            <Badge tone={group.active !== false ? 'success' : 'neutral'}>
                              {group.active !== false ? 'Activo' : 'Inactivo'}
                            </Badge>
                          </td>
                          <td>
                            <div className="cm-row-actions">
                              <button
                                type="button"
                                className="btn--sm"
                                onClick={() => openGroupDrawer({ mode: 'edit', group })}
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                className="btn--sm btn--danger"
                                onClick={() => {
                                  clear();
                                  setDeleteGroupTarget(group);
                                }}
                              >
                                Eliminar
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
          </section>
        </>
      )}

      {categoryDrawer && (
        <Drawer
          open
          width="lg"
          title={categoryDrawer.mode === 'edit' ? 'Editar categoría' : 'Nueva categoría'}
          subtitle={
            categoryDrawer.mode === 'edit'
              ? 'Actualiza los datos de la categoría. El identificador y la clave no cambian.'
              : 'La nueva categoría aparecerá en el catálogo cuando guardes.'
          }
          onClose={closeCategoryDrawer}
        >
          <CategoryForm
            key={categoryDrawer.mode === 'edit' ? `edit-${categoryDrawer.category.id}` : 'new'}
            category={categoryDrawer.mode === 'edit' ? categoryDrawer.category : undefined}
            groups={sortedGroups}
            defaultSortOrder={nextCategoryOrder}
            saving={saving}
            error={dialogError}
            onSave={(values) => void handleSaveCategory(values)}
            onCancel={closeCategoryDrawer}
          />
        </Drawer>
      )}

      {groupDrawer && (
        <Drawer
          open
          width="md"
          title={
            groupDrawer.mode === 'edit' ? 'Editar grupo de navegación' : 'Nuevo grupo de navegación'
          }
          subtitle="Agrupa categorías para mostrarlas juntas en el menú del sitio."
          onClose={closeGroupDrawer}
        >
          <GroupForm
            key={groupDrawer.mode === 'edit' ? `edit-${groupDrawer.group.id}` : 'new'}
            group={groupDrawer.mode === 'edit' ? groupDrawer.group : undefined}
            defaultSortOrder={nextGroupOrder}
            saving={saving}
            error={dialogError}
            onSave={(values) => void handleSaveGroup(values)}
            onCancel={closeGroupDrawer}
          />
        </Drawer>
      )}

      {deleteCategoryTarget && (
        <DeleteCategoryModal
          key={deleteCategoryTarget.id}
          category={deleteCategoryTarget}
          categories={sortedCategories}
          productCounts={page.data?.product_counts}
          onCancel={() => setDeleteCategoryTarget(null)}
          onConfirm={(reassignTo) => void handleDeleteCategory(deleteCategoryTarget, reassignTo)}
        />
      )}

      {deleteGroupTarget && (
        <DeleteGroupModal
          key={deleteGroupTarget.id}
          group={deleteGroupTarget}
          categoriesUsing={allCategories.filter((c) => c.nav_group === deleteGroupTarget.id)}
          onCancel={() => setDeleteGroupTarget(null)}
          onConfirm={() => void handleDeleteGroup(deleteGroupTarget)}
        />
      )}

      {deleteSubTarget && (
        <Modal open title="Eliminar subcategoría" onClose={() => setDeleteSubTarget(null)}>
          <p>
            ¿Eliminar «{deleteSubTarget.subcategory.title || deleteSubTarget.subcategory.id}» de{' '}
            {deleteSubTarget.categoryName}?
          </p>
          <p className="cm-field__hint">
            Esta acción quita la subcategoría del registro de categorías; los productos no cambian.
          </p>
          <div className="cm-modal__footer">
            <button type="button" className="btn--ghost" onClick={() => setDeleteSubTarget(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn--danger"
              disabled={saving}
              onClick={() => void handleDeleteSub()}
            >
              Eliminar subcategoría
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}

function FormErrorBanner({
  message,
  onRetry,
  saving,
}: {
  message: string;
  onRetry: () => void;
  saving: boolean;
}): React.ReactElement {
  return (
    <div className="cm-feedback cm-feedback--error" role="alert">
      <span className="cm-feedback__content">
        <Icon name="alert-triangle" size={15} />
        <span>{message}</span>
      </span>
      <button type="button" className="btn--sm" onClick={onRetry} disabled={saving}>
        Reintentar
      </button>
    </div>
  );
}

function CategoryForm({
  category,
  groups,
  defaultSortOrder,
  saving,
  error,
  onSave,
  onCancel,
}: {
  category?: CategoryRecord;
  groups: NavGroupRecord[];
  defaultSortOrder: number;
  saving: boolean;
  error?: string | null;
  onSave: (values: CategoryFormValues) => void;
  onCancel: () => void;
}): React.ReactElement {
  const editing = Boolean(category);
  const [id, setId] = useState(category?.id ?? '');
  const [displayName, setDisplayName] = useState(category ? categoryName(category) : '');
  const [key, setKey] = useState(category?.key ?? '');
  const [slug, setSlug] = useState(category?.slug ?? '');
  const [navGroup, setNavGroup] = useState(category?.nav_group ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [sortOrder, setSortOrder] = useState(String(category?.sort_order ?? defaultSortOrder));
  const [active, setActive] = useState(category ? category.active !== false : true);
  const [formError, setFormError] = useState<string | null>(null);
  const idTouched = useRef(editing);
  const keyTouched = useRef(editing);
  const slugTouched = useRef(editing);

  function handleDisplayName(value: string): void {
    setDisplayName(value);
    if (editing) return;
    const nextSlug = slugify(value);
    if (!nextSlug) return;
    if (!idTouched.current) setId(nextSlug);
    if (!slugTouched.current) setSlug(nextSlug);
    if (!keyTouched.current) setKey(nextSlug);
  }

  function submitValues(): void {
    const trimmedId = id.trim();
    const trimmedName = displayName.trim();
    const trimmedKey = key.trim();
    const trimmedSlug = slug.trim();
    if (!trimmedId || !trimmedName || !trimmedKey || !trimmedSlug) {
      setFormError('Completa el identificador, el nombre visible, la clave y el slug.');
      return;
    }
    setFormError(null);
    const parsedOrder = Number(sortOrder);
    onSave({
      id: trimmedId,
      display_name: trimmedName,
      key: trimmedKey,
      slug: trimmedSlug,
      nav_group: navGroup,
      description: description.trim(),
      sort_order: Number.isFinite(parsedOrder) ? Math.trunc(parsedOrder) : 0,
      active,
    });
  }

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    submitValues();
  }

  const hasLegacyGroup =
    editing && navGroup !== '' && !groups.some((group) => group.id === navGroup);

  return (
    <form className="cm-form" onSubmit={handleSubmit}>
      <div className="cm-form-grid">
        <div className="cm-field cm-field--full">
          <label className="cm-field__label" htmlFor="category-display-name">
            Nombre visible
          </label>
          <input
            id="category-display-name"
            required
            value={displayName}
            onChange={(e) => handleDisplayName(e.currentTarget.value)}
            placeholder="p. ej. Lácteos"
          />
          <p className="cm-field__hint">Es el nombre que verán los clientes en la tienda.</p>
        </div>

        {editing && category ? (
          <div className="cm-field cm-field--full">
            <div className="cm-readonly-row">
              <div>
                <span className="cm-field__label">Identificador</span>
                <code>{category.id}</code>
              </div>
              <div>
                <span className="cm-field__label">Clave para productos</span>
                <code>{category.key}</code>
              </div>
            </div>
            <p className="cm-field__hint">
              La clave conecta los productos con esta categoría y no se puede cambiar desde aquí.
            </p>
          </div>
        ) : (
          <>
            <div className="cm-field">
              <label className="cm-field__label" htmlFor="category-id">
                Identificador
              </label>
              <input
                id="category-id"
                required
                value={id}
                onChange={(e) => {
                  idTouched.current = true;
                  setId(e.currentTarget.value);
                }}
                placeholder="p. ej. lacteos"
              />
              <p className="cm-field__hint">Nombre interno único; no se puede cambiar después.</p>
            </div>
            <div className="cm-field">
              <label className="cm-field__label" htmlFor="category-key">
                Clave para productos
              </label>
              <input
                id="category-key"
                required
                value={key}
                onChange={(e) => {
                  keyTouched.current = true;
                  setKey(e.currentTarget.value);
                }}
                placeholder="p. ej. lacteos"
              />
              <p className="cm-field__hint">
                Debe coincidir con la categoría que usan los productos del catálogo.
              </p>
            </div>
          </>
        )}

        <div className="cm-field">
          <label className="cm-field__label" htmlFor="category-slug">
            Slug
          </label>
          <input
            id="category-slug"
            required
            value={slug}
            onChange={(e) => {
              slugTouched.current = true;
              setSlug(e.currentTarget.value);
            }}
            placeholder="p. ej. lacteos"
          />
          <p className="cm-field__hint">Se usa en la dirección y en la imagen para compartir.</p>
        </div>
        <div className="cm-field">
          <label className="cm-field__label" htmlFor="category-nav-group">
            Grupo de navegación
          </label>
          <select
            id="category-nav-group"
            value={navGroup}
            onChange={(e) => setNavGroup(e.currentTarget.value)}
          >
            <option value="">Sin grupo</option>
            {hasLegacyGroup && <option value={navGroup}>{navGroup} (grupo no encontrado)</option>}
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {groupName(group)}
              </option>
            ))}
          </select>
          <p className="cm-field__hint">Dónde aparece esta categoría en el menú del sitio.</p>
        </div>

        <div className="cm-field cm-field--full">
          <label className="cm-field__label" htmlFor="category-description">
            Descripción
          </label>
          <textarea
            id="category-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.currentTarget.value)}
            placeholder="Texto breve para la página de la categoría"
          />
        </div>

        <div className="cm-field">
          <label className="cm-field__label" htmlFor="category-sort-order">
            Orden
          </label>
          <input
            id="category-sort-order"
            type="number"
            step="1"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.currentTarget.value)}
          />
          <p className="cm-field__hint">Menor número aparece primero.</p>
        </div>
        <div className="cm-field">
          <span className="cm-field__label">Estado</span>
          <label className="cm-checkbox-field" htmlFor="category-active">
            <input
              id="category-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.currentTarget.checked)}
            />
            <span>Activa</span>
          </label>
        </div>
      </div>

      {error && <FormErrorBanner message={error} onRetry={submitValues} saving={saving} />}

      {formError && (
        <p className="cm-field__error" role="alert">
          {formError}
        </p>
      )}

      <div className="cm-form-footer">
        <button type="button" className="btn--ghost" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" className="btn--primary" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

function GroupForm({
  group,
  defaultSortOrder,
  saving,
  error,
  onSave,
  onCancel,
}: {
  group?: NavGroupRecord;
  defaultSortOrder: number;
  saving: boolean;
  error?: string | null;
  onSave: (values: GroupFormValues) => void;
  onCancel: () => void;
}): React.ReactElement {
  const editing = Boolean(group);
  const [id, setId] = useState(group?.id ?? '');
  const [displayName, setDisplayName] = useState(group ? groupName(group) : '');
  const [sortOrder, setSortOrder] = useState(String(group?.sort_order ?? defaultSortOrder));
  const [active, setActive] = useState(group ? group.active !== false : true);
  const [formError, setFormError] = useState<string | null>(null);
  const idTouched = useRef(editing);

  function submitValues(): void {
    const trimmedId = id.trim();
    const trimmedName = displayName.trim();
    if (!trimmedId || !trimmedName) {
      setFormError('Completa el identificador y el nombre visible.');
      return;
    }
    setFormError(null);
    const parsedOrder = Number(sortOrder);
    onSave({
      id: trimmedId,
      display_name: trimmedName,
      sort_order: Number.isFinite(parsedOrder) ? Math.trunc(parsedOrder) : 0,
      active,
    });
  }

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    submitValues();
  }

  function handleDisplayName(value: string): void {
    setDisplayName(value);
    if (editing) return;
    const nextId = slugify(value);
    if (nextId && !idTouched.current) setId(nextId);
  }

  return (
    <form className="cm-form" onSubmit={handleSubmit}>
      <div className="cm-form-grid">
        <div className="cm-field cm-field--full">
          <label className="cm-field__label" htmlFor="group-display-name">
            Nombre visible
          </label>
          <input
            id="group-display-name"
            required
            value={displayName}
            onChange={(e) => handleDisplayName(e.currentTarget.value)}
            placeholder="p. ej. Despensa"
          />
          <p className="cm-field__hint">Es el título del grupo en el menú del sitio.</p>
        </div>

        {editing && group ? (
          <div className="cm-field cm-field--full">
            <span className="cm-field__label">Identificador</span>
            <code>{group.id}</code>
            <p className="cm-field__hint">El identificador no se puede cambiar después.</p>
          </div>
        ) : (
          <div className="cm-field cm-field--full">
            <label className="cm-field__label" htmlFor="group-id">
              Identificador
            </label>
            <input
              id="group-id"
              required
              value={id}
              onChange={(e) => {
                idTouched.current = true;
                setId(e.currentTarget.value);
              }}
              placeholder="p. ej. despensa"
            />
            <p className="cm-field__hint">Nombre interno único; no se puede cambiar después.</p>
          </div>
        )}

        <div className="cm-field">
          <label className="cm-field__label" htmlFor="group-sort-order">
            Orden
          </label>
          <input
            id="group-sort-order"
            type="number"
            step="1"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.currentTarget.value)}
          />
          <p className="cm-field__hint">Menor número aparece primero.</p>
        </div>
        <div className="cm-field">
          <span className="cm-field__label">Estado</span>
          <label className="cm-checkbox-field" htmlFor="group-active">
            <input
              id="group-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.currentTarget.checked)}
            />
            <span>Activo</span>
          </label>
        </div>
      </div>

      {error && <FormErrorBanner message={error} onRetry={submitValues} saving={saving} />}

      {formError && (
        <p className="cm-field__error" role="alert">
          {formError}
        </p>
      )}

      <div className="cm-form-footer">
        <button type="button" className="btn--ghost" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" className="btn--primary" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

function SubcategoryForm({
  initial,
  defaultOrder,
  saving,
  error,
  onSave,
  onCancel,
}: {
  initial?: Subcategory;
  defaultOrder: number;
  saving: boolean;
  error?: string | null;
  onSave: (values: SubcategoryFormValues) => void;
  onCancel: () => void;
}): React.ReactElement {
  const editing = Boolean(initial);
  const [id, setId] = useState(initial?.id ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [productKey, setProductKey] = useState(initial?.product_key ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [order, setOrder] = useState(String(initial?.order ?? defaultOrder));
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const idTouched = useRef(editing);
  const slugTouched = useRef(editing);

  function handleTitle(value: string): void {
    setTitle(value);
    if (editing) return;
    const nextSlug = slugify(value);
    if (!nextSlug) return;
    if (!idTouched.current) setId(nextSlug);
    if (!slugTouched.current) setSlug(nextSlug);
  }

  function submitValues(): void {
    const trimmedId = id.trim();
    const trimmedTitle = title.trim();
    const trimmedProductKey = productKey.trim();
    const trimmedSlug = slug.trim();
    if (!trimmedId || !trimmedTitle || !trimmedProductKey || !trimmedSlug) {
      setFormError('Completa el identificador, el título, la clave y el slug.');
      return;
    }
    setFormError(null);
    const parsedOrder = Number(order);
    onSave({
      id: trimmedId,
      title: trimmedTitle,
      product_key: trimmedProductKey,
      slug: trimmedSlug,
      description: description.trim(),
      order: Number.isFinite(parsedOrder) ? Math.trunc(parsedOrder) : 0,
      enabled,
    });
  }

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    submitValues();
  }

  return (
    <form className="cm-form cm-subcategory-form" onSubmit={handleSubmit}>
      <div className="cm-form-grid">
        <div className="cm-field cm-field--full">
          <label className="cm-field__label" htmlFor={`sub-title-${initial?.id ?? 'new'}`}>
            Título
          </label>
          <input
            id={`sub-title-${initial?.id ?? 'new'}`}
            required
            value={title}
            onChange={(e) => handleTitle(e.currentTarget.value)}
            placeholder="p. ej. Cítricos"
          />
        </div>

        {editing && initial ? (
          <div className="cm-field">
            <span className="cm-field__label">Identificador</span>
            <code>{initial.id}</code>
          </div>
        ) : (
          <div className="cm-field">
            <label className="cm-field__label" htmlFor="sub-id">
              Identificador
            </label>
            <input
              id="sub-id"
              required
              value={id}
              onChange={(e) => {
                idTouched.current = true;
                setId(e.currentTarget.value);
              }}
              placeholder="p. ej. citricos"
            />
          </div>
        )}

        <div className="cm-field">
          <label className="cm-field__label" htmlFor={`sub-product-key-${initial?.id ?? 'new'}`}>
            Clave para productos
          </label>
          <input
            id={`sub-product-key-${initial?.id ?? 'new'}`}
            required
            value={productKey}
            onChange={(e) => setProductKey(e.currentTarget.value)}
            placeholder="p. ej. Citricos"
          />
          <p className="cm-field__hint">
            Clave que usan los productos para esta subcategoría. No la cambies si ya hay productos
            clasificados aquí.
          </p>
        </div>

        <div className="cm-field">
          <label className="cm-field__label" htmlFor={`sub-slug-${initial?.id ?? 'new'}`}>
            Slug
          </label>
          <input
            id={`sub-slug-${initial?.id ?? 'new'}`}
            required
            value={slug}
            onChange={(e) => {
              slugTouched.current = true;
              setSlug(e.currentTarget.value);
            }}
            placeholder="p. ej. citricos"
          />
        </div>
        <div className="cm-field">
          <label className="cm-field__label" htmlFor={`sub-order-${initial?.id ?? 'new'}`}>
            Orden
          </label>
          <input
            id={`sub-order-${initial?.id ?? 'new'}`}
            type="number"
            step="1"
            value={order}
            onChange={(e) => setOrder(e.currentTarget.value)}
          />
        </div>
        <div className="cm-field cm-field--full">
          <label className="cm-field__label" htmlFor={`sub-description-${initial?.id ?? 'new'}`}>
            Descripción
          </label>
          <textarea
            id={`sub-description-${initial?.id ?? 'new'}`}
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.currentTarget.value)}
            placeholder="Texto breve para la subcategoría"
          />
        </div>
        <div className="cm-field">
          <span className="cm-field__label">Estado</span>
          <label className="cm-checkbox-field" htmlFor={`sub-enabled-${initial?.id ?? 'new'}`}>
            <input
              id={`sub-enabled-${initial?.id ?? 'new'}`}
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.currentTarget.checked)}
            />
            <span>Activa</span>
          </label>
        </div>
      </div>

      {error && <FormErrorBanner message={error} onRetry={submitValues} saving={saving} />}

      {formError && (
        <p className="cm-field__error" role="alert">
          {formError}
        </p>
      )}

      <div className="cm-form-footer">
        <button type="button" className="btn--ghost" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button type="submit" className="btn--primary" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  );
}

function DeleteCategoryModal({
  category,
  categories,
  productCounts,
  onCancel,
  onConfirm,
}: {
  category: CategoryRecord;
  categories: CategoryRecord[];
  productCounts?: Record<string, number>;
  onCancel: () => void;
  onConfirm: (reassignTo?: string) => void;
}): React.ReactElement {
  const [targetId, setTargetId] = useState('');
  const otherCategories = categories.filter((c) => c.id !== category.id);
  const countsKnown = productCounts !== undefined;
  const productCount = productCounts?.[category.id] ?? 0;
  const needsReassign = productCount > 0;
  const showTarget = needsReassign || !countsKnown;
  const canConfirm = !needsReassign || (targetId !== '' && otherCategories.length > 0);
  const subCount = (category.subcategories ?? []).length;

  return (
    <Modal open title="Eliminar categoría" onClose={onCancel}>
      <p>
        ¿Eliminar <strong>{categoryName(category)}</strong>?
      </p>
      {needsReassign ? (
        <>
          <p className="cm-field__hint">
            Esta categoría tiene {productCount} producto{productCount === 1 ? '' : 's'}. Elige una
            categoría destino para reasignarlos antes de eliminarla.
          </p>
          {otherCategories.length === 0 && (
            <p className="cm-field__error">
              No hay otra categoría para reasignar. Crea una primero.
            </p>
          )}
        </>
      ) : (
        <p className="cm-field__hint">
          {countsKnown
            ? 'Esta categoría no tiene productos asociados.'
            : 'No se informó el uso de productos; el servidor validará si está en uso.'}
        </p>
      )}
      {showTarget && (
        <div className="cm-field">
          <label className="cm-field__label" htmlFor="delete-category-target">
            Categoría destino
          </label>
          <select
            id="delete-category-target"
            value={targetId}
            onChange={(e) => setTargetId(e.currentTarget.value)}
            disabled={otherCategories.length === 0}
          >
            <option value="">{needsReassign ? 'Selecciona una categoría…' : 'No reasignar'}</option>
            {otherCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {categoryName(c)}
                {countsKnown ? ` (${productCounts?.[c.id] ?? 0} productos)` : ''}
              </option>
            ))}
          </select>
        </div>
      )}
      {subCount > 0 && (
        <p className="cm-field__hint">
          También tiene {subCount} subcategoría{subCount === 1 ? '' : 's'}; se eliminarán junto con
          la categoría.
        </p>
      )}
      <div className="cm-modal__footer">
        <button type="button" className="btn--ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn--danger"
          disabled={!canConfirm}
          onClick={() => onConfirm(targetId || undefined)}
        >
          Eliminar categoría
        </button>
      </div>
    </Modal>
  );
}

function DeleteGroupModal({
  group,
  categoriesUsing,
  onCancel,
  onConfirm,
}: {
  group: NavGroupRecord;
  categoriesUsing: CategoryRecord[];
  onCancel: () => void;
  onConfirm: () => void;
}): React.ReactElement {
  const inUse = categoriesUsing.length > 0;
  return (
    <Modal open title="Eliminar grupo de navegación" onClose={onCancel}>
      <p>
        ¿Eliminar <strong>{groupName(group)}</strong>?
      </p>
      {inUse ? (
        <p className="cm-field__error">
          Este grupo tiene {categoriesUsing.length} categoría
          {categoriesUsing.length === 1 ? '' : 's'} asignada
          {categoriesUsing.length === 1 ? '' : 's'} ({categoriesUsing.map(categoryName).join(', ')}
          ). Reasígnalas a otro grupo antes de eliminarlo.
        </p>
      ) : (
        <p className="cm-field__hint">Este grupo no tiene categorías asignadas.</p>
      )}
      <div className="cm-modal__footer">
        <button type="button" className="btn--ghost" onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className="btn--danger" disabled={inUse} onClick={onConfirm}>
          Eliminar grupo
        </button>
      </div>
    </Modal>
  );
}
