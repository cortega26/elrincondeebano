import React, { useState, useRef } from 'react';
import { ContentManagerClient, ApiRequestError } from '../../api/client.ts';
import type { CategoryResponse } from '../../api/client.ts';
import type { CategoryRecord, Subcategory } from '../../../shared/schemas/category.ts';
import { foldAccents } from '../../../shared/text.ts';
import { useResource } from '../hooks/useResource.ts';
import { useFeedback } from '../hooks/useFeedback.ts';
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

export function CategoriesPage(): React.ReactElement {
  // Plan 254: the categories read (data/loading/error plus every refresh)
  // comes from useResource, and the action notices — success strings and the
  // action errors the old setError carried — come from useFeedback, the same
  // 242 pattern as Media/History/Publication. The undo/redo apparatus
  // (stacks, session persistence, move-on-success timing) stays local.
  const page = useResource<CategoryResponse>(() => client.getCategories(), []);
  const { feedback, notify, clear } = useFeedback();
  const [editing, setEditing] = useState<CategoryRecord | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  // Plan 096: category search + status filter.
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryStatus, setCategoryStatus] = useState('all');
  const [addingSub, setAddingSub] = useState<string | null>(null);
  const [editingSub, setEditingSub] = useState<{
    categoryId: string;
    subcategory: Subcategory;
  } | null>(null);
  // Plan 127 F2.1: undo/redo stacks for category record operations.
  const undoStack = useRef<CategoryUndoEntry[]>(loadStack(CATEGORY_UNDO_KEY));
  const redoStack = useRef<CategoryUndoEntry[]>(loadStack(CATEGORY_REDO_KEY));
  const [stackVersion, setStackVersion] = useState(0);

  function categoryRecordById(id: string): CategoryRecord | undefined {
    return page.data?.categories?.find((c) => c.id === id) ?? undefined;
  }

  function syncStackState(): void {
    saveStack(CATEGORY_UNDO_KEY, undoStack.current);
    saveStack(CATEGORY_REDO_KEY, redoStack.current);
    setStackVersion((v) => v + 1);
  }

  // Plan 127 F2.1: undo/redo for category record operations (create,
  // update, delete+reassign). The record snapshot is restored via the batch
  // endpoint; reassigned products stay under the target (documented).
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
      await handleMutationError(err);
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
          // Plan 129: redo re-applies the POST-update snapshot. Legacy
          // entries (before the fix) have no `next` — fall back to
          // `previous` to keep the old behavior.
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
      await handleMutationError(err);
    }
  }

  async function handleMutationError(err: unknown): Promise<void> {
    if (err instanceof ApiRequestError && err.status === 409) {
      await page.reload();
      notify('error', 'La categoría cambió; recarga y reintenta');
    } else {
      notify('error', (err as Error).message);
    }
  }

  async function handleDelete(id: string): Promise<void> {
    // Plan 096: offer reassignment for categories in use — the server
    // rejects the plain delete with CATEGORY_IN_USE otherwise.
    const reassignTo =
      window
        .prompt(
          `Eliminar la categoría "${id}". Si está en uso, escribe el ID de la categoría destino para reasignar sus productos (vacío = bloquear si está en uso):`
        )
        ?.trim() ?? '';
    const previousRecord = categoryRecordById(id);
    try {
      await client.deleteCategory(id, page.data?.rev ?? 0, reassignTo || undefined);
      if (previousRecord) {
        undoStack.current.push(
          buildCategoryUndoEntry('delete', id, {
            previous: previousRecord,
            reassignedTo: reassignTo || undefined,
          })
        );
        redoStack.current = [];
        syncStackState();
      }
      notify(
        'success',
        reassignTo
          ? `Categoría eliminada, productos reasignados a ${reassignTo} ✓`
          : 'Categoría eliminada ✓'
      );
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleUpdateGroup(
    id: string,
    changes: { display_name?: { default?: string }; active?: boolean }
  ): Promise<void> {
    try {
      await client.updateNavGroup(id, page.data?.rev ?? 0, changes);
      notify('success', 'Grupo actualizado ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleDeleteGroup(id: string): Promise<void> {
    if (!window.confirm(`¿Eliminar el grupo de navegación "${id}"?`)) return;
    try {
      await client.deleteNavGroup(id, page.data?.rev ?? 0);
      notify('success', 'Grupo eliminado ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleSave(form: Record<string, unknown>): Promise<void> {
    try {
      if (editing) {
        const previousRecord = categoryRecordById(editing.id);
        await client.updateCategory(editing.id, form, page.data?.rev ?? 0);
        if (previousRecord) {
          // Plan 129: the redo entry must carry the post-edit snapshot, not
          // just the pre-edit one. The post-state is the previous record with
          // the submitted (defined) changes applied — mirrors the server's
          // PATCH merge, so untouched fields (description, subcategories)
          // survive a redo.
          const nextRecord = {
            ...previousRecord,
            ...Object.fromEntries(Object.entries(form).filter(([, v]) => v !== undefined)),
          } as unknown as CategoryRecord;
          undoStack.current.push(
            buildCategoryUndoEntry('update', editing.id, {
              previous: previousRecord,
              next: nextRecord,
            })
          );
          redoStack.current = [];
          syncStackState();
        }
      } else {
        const created = form as unknown as CategoryRecord;
        await client.createCategory(
          { id: created.id, key: created.key, slug: created.slug },
          page.data?.rev ?? 0
        );
        undoStack.current.push(buildCategoryUndoEntry('create', created.id, { previous: created }));
        redoStack.current = [];
        syncStackState();
      }
      setEditing(null);
      setAdding(false);
      notify('success', editing ? 'Categoría actualizada ✓' : 'Categoría creada ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleSaveGroup(form: Record<string, unknown>): Promise<void> {
    try {
      await client.createNavGroup(
        form as { id: string; display_name?: { default?: string } },
        page.data?.rev ?? 0
      );
      setAddingGroup(false);
      notify('success', 'Grupo creado ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleCreateSub(categoryId: string, form: Record<string, unknown>): Promise<void> {
    try {
      await client.createSubcategory(
        categoryId,
        form as { id: string; title: string; product_key: string; slug: string },
        page.data?.rev ?? 0
      );
      setAddingSub(null);
      notify('success', 'Subcategoría creada ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleUpdateSub(
    categoryId: string,
    subId: string,
    changes: Record<string, unknown>
  ): Promise<void> {
    try {
      await client.updateSubcategory(categoryId, subId, changes, page.data?.rev ?? 0);
      setEditingSub(null);
      notify('success', 'Subcategoría actualizada ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  async function handleDeleteSub(categoryId: string, subId: string): Promise<void> {
    if (!window.confirm(`¿Eliminar la subcategoría "${subId}"?`)) return;
    try {
      await client.deleteSubcategory(categoryId, subId, page.data?.rev ?? 0);
      notify('success', 'Subcategoría eliminada ✓');
      await page.reload();
    } catch (err) {
      await handleMutationError(err);
    }
  }

  function toggleExpand(catId: string): void {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) {
        next.delete(catId);
      } else {
        next.add(catId);
      }
      return next;
    });
  }

  // Plan 242/254: action notices win over the load error (the old pair was
  // last-write-wins too); the page-level error branch renders either one
  // with the exact former markup.
  const actionError = feedback?.kind === 'error' ? feedback.message : null;
  const errorMessage = actionError ?? page.error;
  const statusMessage = feedback && feedback.kind !== 'error' ? feedback.message : null;

  if (errorMessage) {
    return (
      <main role="main" aria-label="Categorías">
        <h1>Categorías</h1>
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <button
            onClick={() => void handleUndoCategory()}
            disabled={undoStack.current.length === 0}
          >
            ↩ Deshacer categoría
          </button>
          <button
            onClick={() => void handleRedoCategory()}
            disabled={redoStack.current.length === 0}
          >
            ↪ Rehacer categoría
          </button>
          {stackVersion >= 0 && null}
        </div>
        <p role="alert">{errorMessage}</p>
        <button
          onClick={() => {
            clear();
            void page.reload();
          }}
        >
          Reintentar
        </button>
      </main>
    );
  }

  const categories = page.data?.categories ?? [];
  // Plan 096: derived — search by name/key/slug, status filter.
  const filteredCategories = categories.filter((cat) => {
    if (categoryStatus === 'active' && cat.active === false) return false;
    if (categoryStatus === 'inactive' && cat.active !== false) return false;
    const needle = categorySearch.toLowerCase().trim();
    if (!needle) return true;
    return (
      (cat.display_name?.default ?? '').toLowerCase().includes(needle) ||
      (cat.key ?? '').toLowerCase().includes(needle) ||
      (cat.slug ?? '').toLowerCase().includes(needle)
    );
  });
  const groups = page.data?.nav_groups ?? [];

  return (
    <main role="main" aria-label="Categorías">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Categorías ({filteredCategories.length})</h1>
          <span className="cm-page-header__subtitle">
            Taxonomía del catálogo, grupos de navegación y subcategorías
          </span>
        </div>
      </div>

      {/* Plan 096: search + status filter + expand/collapse all */}
      <div className="cm-filter-bar">
        <div className="cm-filter-row">
          <input
            type="search"
            value={categorySearch}
            onChange={(e) => setCategorySearch(e.currentTarget.value)}
            placeholder="Buscar por nombre, key o slug…"
            style={{ width: '240px' }}
            aria-label="Buscar categoría"
          />
          <select
            value={categoryStatus}
            onChange={(e) => setCategoryStatus(e.currentTarget.value)}
            aria-label="Filtrar por estado"
          >
            <option value="all">Todas</option>
            <option value="active">Activas</option>
            <option value="inactive">Inactivas</option>
          </select>
          <button
            type="button"
            className="btn--sm"
            onClick={() => {
              setExpandedCategories(new Set(categories.map((c) => c.id)));
            }}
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

      {/* Navigation */}

      {statusMessage && (
        <div role="status" aria-live="polite" className="cm-feedback cm-feedback--success">
          <span>{statusMessage}</span>
          <button
            type="button"
            className="cm-feedback__close"
            onClick={() => clear()}
            aria-label="Descartar aviso"
          >
            ×
          </button>
        </div>
      )}

      {page.loading && <p>Cargando…</p>}

      {/* Nav Groups */}
      <section aria-label="Grupos de navegación" className="cm-card">
        <div className="cm-card__header">
          <h2>Grupos ({groups.length})</h2>
          <button type="button" className="btn--sm" onClick={() => setAddingGroup(true)}>
            + Añadir
          </button>
        </div>
        {addingGroup && (
          <CategoryForm
            fields={['id', 'display_name']}
            onSave={(form) => {
              void handleSaveGroup(form);
            }}
            onCancel={() => setAddingGroup(false)}
          />
        )}
        {groups.length > 0 && (
          <table
            aria-label="Grupos"
            style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}
          >
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '0.25rem' }}>ID</th>
                <th style={{ textAlign: 'left', padding: '0.25rem' }}>Nombre</th>
                <th style={{ padding: '0.25rem' }}>Activo</th>
                <th style={{ padding: '0.25rem' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id}>
                  <td style={{ padding: '0.25rem' }}>
                    <code>{g.id}</code>
                  </td>
                  <td style={{ padding: '0.25rem' }}>{g.display_name?.default ?? g.id}</td>
                  <td style={{ padding: '0.25rem', textAlign: 'center' }}>
                    {g.active !== false ? '✓' : '✗'}
                  </td>
                  <td style={{ padding: '0.25rem' }}>
                    <button
                      style={{ fontSize: '0.8rem', padding: '0.1rem 0.3rem' }}
                      onClick={() => {
                        // Plan 096: rename label, toggle active, reorder.
                        const label = window
                          .prompt('Nombre del grupo:', g.display_name?.default ?? g.id)
                          ?.trim();
                        if (label === undefined) return;
                        const active = window.confirm(
                          '¿Grupo activo? (Aceptar = sí, Cancelar = no)'
                        );
                        void handleUpdateGroup(g.id, {
                          display_name: { default: label || g.id },
                          active,
                        });
                      }}
                    >
                      Editar
                    </button>{' '}
                    <button
                      style={{ fontSize: '0.8rem', padding: '0.1rem 0.3rem' }}
                      onClick={() => {
                        void handleDeleteGroup(g.id);
                      }}
                    >
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <button onClick={() => void handleUndoCategory()} disabled={undoStack.current.length === 0}>
          ↩ Deshacer categoría
        </button>
        <button onClick={() => void handleRedoCategory()} disabled={redoStack.current.length === 0}>
          ↪ Rehacer categoría
        </button>
        {stackVersion >= 0 && null}
      </div>
      {/* Categories */}
      <section aria-label="Categorías">
        <h2>
          Categorías
          <button
            onClick={() => setAdding(true)}
            style={{ marginLeft: '0.5rem', fontSize: '0.9rem', padding: '0.1rem 0.5rem' }}
          >
            + Añadir
          </button>
        </h2>
        {adding && (
          <CategoryForm
            fields={['id', 'key', 'slug', 'display_name', 'nav_group', 'sort_order']}
            onSave={(form) => {
              void handleSave(form);
            }}
            onCancel={() => setAdding(false)}
          />
        )}
        {editing && (
          <CategoryForm
            product={editing}
            // Plan 316: la clave es la llave foránea de los productos; no se edita.
            fields={['slug', 'display_name', 'nav_group', 'sort_order', 'active']}
            onSave={(form) => {
              void handleSave(form);
            }}
            onCancel={() => setEditing(null)}
          />
        )}
        {categories.length === 0 && <p>No hay categorías</p>}
        {categories.length > 0 && (
          <table aria-label="Categorías" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '0.25rem', width: '30px' }}></th>
                <th style={{ textAlign: 'left', padding: '0.25rem' }}>Key</th>
                <th style={{ textAlign: 'left', padding: '0.25rem' }}>Nombre</th>
                <th style={{ textAlign: 'left', padding: '0.25rem' }}>Slug</th>
                <th style={{ padding: '0.25rem' }}>Grupo</th>
                <th style={{ padding: '0.25rem' }}>Orden</th>
                <th style={{ padding: '0.25rem' }}>Activa</th>
                <th style={{ padding: '0.25rem' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredCategories.map((cat) => (
                <React.Fragment key={cat.id}>
                  <tr key={cat.id}>
                    <td style={{ padding: '0.25rem' }}>
                      <button
                        style={{ fontSize: '0.8rem', padding: '0.1rem 0.3rem' }}
                        onClick={() => toggleExpand(cat.id)}
                        aria-label={
                          expandedCategories.has(cat.id)
                            ? 'Colapsar subcategorías'
                            : 'Expandir subcategorías'
                        }
                      >
                        {expandedCategories.has(cat.id) ? '▼' : '▶'}
                      </button>
                    </td>
                    <td style={{ padding: '0.25rem' }}>
                      <code>{cat.key}</code>
                    </td>
                    <td style={{ padding: '0.25rem' }}>{cat.display_name?.default ?? cat.id}</td>
                    <td style={{ padding: '0.25rem' }}>{cat.slug}</td>
                    <td style={{ padding: '0.25rem' }}>{cat.nav_group ?? '—'}</td>
                    <td style={{ padding: '0.25rem' }}>{cat.sort_order}</td>
                    <td style={{ padding: '0.25rem', textAlign: 'center' }}>
                      {cat.active !== false ? '✓' : '✗'}
                    </td>
                    <td style={{ padding: '0.25rem', whiteSpace: 'nowrap' }}>
                      <button
                        style={{ fontSize: '0.8rem', padding: '0.1rem 0.3rem' }}
                        onClick={() => setEditing(cat)}
                      >
                        Editar
                      </button>{' '}
                      <button
                        style={{ fontSize: '0.8rem', padding: '0.1rem 0.3rem' }}
                        onClick={() => {
                          void handleDelete(cat.id);
                        }}
                      >
                        Eliminar
                      </button>
                    </td>
                  </tr>
                  {expandedCategories.has(cat.id) && (
                    <tr key={`${cat.id}-sub`}>
                      <td colSpan={8} style={{ padding: '0.5rem 1rem', background: '#fafafa' }}>
                        <div
                          style={{
                            marginBottom: '0.5rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <strong>Subcategorías ({(cat.subcategories ?? []).length})</strong>
                          <button
                            style={{ fontSize: '0.8rem', padding: '0.1rem 0.5rem' }}
                            onClick={() => setAddingSub(cat.id)}
                          >
                            + Añadir Subcategoría
                          </button>
                        </div>
                        {addingSub === cat.id && (
                          <SubcategoryForm
                            categoryId={cat.id}
                            onSave={(form) => {
                              void handleCreateSub(cat.id, form);
                            }}
                            onCancel={() => setAddingSub(null)}
                          />
                        )}
                        {editingSub && editingSub.categoryId === cat.id && (
                          <SubcategoryForm
                            categoryId={cat.id}
                            initial={editingSub.subcategory}
                            onSave={(form) => {
                              void handleUpdateSub(cat.id, editingSub.subcategory.id, form);
                            }}
                            onCancel={() => setEditingSub(null)}
                          />
                        )}
                        {(cat.subcategories ?? []).length > 0 ? (
                          <table
                            style={{
                              width: '100%',
                              borderCollapse: 'collapse',
                              fontSize: '0.85rem',
                            }}
                          >
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left', padding: '0.15rem 0.25rem' }}>
                                  ID
                                </th>
                                <th style={{ textAlign: 'left', padding: '0.15rem 0.25rem' }}>
                                  Title
                                </th>
                                <th style={{ textAlign: 'left', padding: '0.15rem 0.25rem' }}>
                                  Key
                                </th>
                                <th style={{ textAlign: 'left', padding: '0.15rem 0.25rem' }}>
                                  Slug
                                </th>
                                <th style={{ padding: '0.15rem 0.25rem' }}>Orden</th>
                                <th style={{ padding: '0.15rem 0.25rem' }}>Activa</th>
                                <th style={{ padding: '0.15rem 0.25rem' }}>Acciones</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(cat.subcategories ?? []).map((sub) => (
                                <tr key={sub.id}>
                                  <td style={{ padding: '0.15rem 0.25rem' }}>
                                    <code>{sub.id}</code>
                                  </td>
                                  <td style={{ padding: '0.15rem 0.25rem' }}>{sub.title}</td>
                                  <td style={{ padding: '0.15rem 0.25rem' }}>{sub.product_key}</td>
                                  <td style={{ padding: '0.15rem 0.25rem' }}>{sub.slug}</td>
                                  <td style={{ padding: '0.15rem 0.25rem' }}>{sub.order}</td>
                                  <td style={{ padding: '0.15rem 0.25rem', textAlign: 'center' }}>
                                    {sub.enabled ? '✓' : '✗'}
                                  </td>
                                  <td style={{ padding: '0.15rem 0.25rem', whiteSpace: 'nowrap' }}>
                                    <button
                                      style={{ fontSize: '0.7rem', padding: '0.05rem 0.25rem' }}
                                      onClick={() =>
                                        setEditingSub({ categoryId: cat.id, subcategory: sub })
                                      }
                                    >
                                      Editar
                                    </button>{' '}
                                    <button
                                      style={{ fontSize: '0.7rem', padding: '0.05rem 0.25rem' }}
                                      onClick={() => {
                                        void handleDeleteSub(cat.id, sub.id);
                                      }}
                                    >
                                      Eliminar
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <p style={{ fontSize: '0.85rem', color: '#6c757d' }}>
                            No hay subcategorías
                          </p>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}

function CategoryForm({
  product,
  fields,
  onSave,
  onCancel,
}: {
  product?: CategoryRecord;
  fields: string[];
  onSave: (data: Record<string, unknown>) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [form, setForm] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const f of fields) {
      if (f === 'id') initial.id = product?.id ?? '';
      if (f === 'key') initial.key = product?.key ?? '';
      if (f === 'slug') initial.slug = product?.slug ?? '';
      if (f === 'display_name') initial.display_name = product?.display_name?.default ?? '';
      if (f === 'nav_group') initial.nav_group = product?.nav_group ?? '';
      if (f === 'sort_order') initial.sort_order = String(product?.sort_order ?? '');
      if (f === 'active') initial.active = product?.active !== false ? 'true' : 'false';
    }
    return initial;
  });

  function handleSubmit(e: React.FormEvent): void {
    e.preventDefault();
    const output: Record<string, unknown> = {};
    for (const f of fields) {
      if (f === 'id') output.id = form.id;
      if (f === 'key') output.key = form.key;
      if (f === 'slug') output.slug = form.slug;
      if (f === 'display_name')
        output.display_name = form.display_name ? { default: form.display_name } : undefined;
      if (f === 'nav_group') output.nav_group = form.nav_group || undefined;
      if (f === 'sort_order') output.sort_order = Number(form.sort_order) || undefined;
      if (f === 'active') output.active = form.active === 'true';
    }
    onSave(output);
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        margin: '0.5rem 0',
        padding: '0.5rem',
        border: '2px solid var(--color-primary)',
        borderRadius: 'var(--radius)',
        display: 'flex',
        gap: '0.5rem',
        flexWrap: 'wrap',
        alignItems: 'center',
      }}
    >
      {fields.map((f) => (
        <label
          key={f}
          style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.85rem' }}
        >
          {f}:
          {f === 'active' ? (
            <select
              value={form.active}
              onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.value }))}
              style={{ padding: '0.15rem' }}
            >
              <option value="true">Sí</option>
              <option value="false">No</option>
            </select>
          ) : (
            <input
              value={form[f] ?? ''}
              onChange={(e) => {
                const value = e.target.value;
                setForm((prev) => {
                  const next = { ...prev, [f]: value };
                  // Plan 096: auto-slug from the title when the fields are
                  // still empty (slugify: lowercase, no accents, dashes).
                  if (f === 'display_name') {
                    const slug = foldAccents(value.toLowerCase())
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-+|-+$/g, '');
                    if (slug) {
                      if (!next.slug) next.slug = slug;
                      if (!next.key) next.key = slug;
                    }
                  }
                  return next;
                });
              }}
              style={{ padding: '0.15rem 0.3rem', width: f === 'display_name' ? '180px' : '100px' }}
            />
          )}
        </label>
      ))}
      <button type="submit" style={{ padding: '0.15rem 0.5rem', fontSize: '0.85rem' }}>
        Guardar
      </button>
      <button
        type="button"
        onClick={onCancel}
        style={{ padding: '0.15rem 0.5rem', fontSize: '0.85rem' }}
      >
        Cancelar
      </button>
    </form>
  );
}

function SubcategoryForm({
  initial,
  onSave,
  onCancel,
}: {
  categoryId: string;
  initial?: Subcategory;
  onSave: (data: Record<string, unknown>) => void;
  onCancel: () => void;
}): React.ReactElement {
  const [id, setId] = useState(initial?.id ?? '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [productKey, setProductKey] = useState(initial?.product_key ?? '');
  const [slug, setSlug] = useState(initial?.slug ?? '');
  const [order, setOrder] = useState(String(initial?.order ?? ''));
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);

  function handleSubmit(e: React.FormEvent): void {
    e.preventDefault();
    onSave({
      id,
      title,
      product_key: productKey,
      slug,
      order: Number(order) || 0,
      enabled,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        margin: '0.5rem 0',
        padding: '0.5rem',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius)',
        display: 'flex',
        gap: '0.5rem',
        flexWrap: 'wrap',
        alignItems: 'center',
        fontSize: '0.85rem',
      }}
    >
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        ID:
        <input
          required
          value={id}
          onChange={(e) => setId(e.target.value)}
          style={{ padding: '0.15rem 0.3rem', width: '100px' }}
          disabled={!!initial}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        Title:
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          style={{ padding: '0.15rem 0.3rem', width: '120px' }}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        Key:
        <input
          required
          value={productKey}
          onChange={(e) => setProductKey(e.target.value)}
          style={{ padding: '0.15rem 0.3rem', width: '100px' }}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        Slug:
        <input
          required
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          style={{ padding: '0.15rem 0.3rem', width: '120px' }}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        Orden:
        <input
          type="number"
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          style={{ padding: '0.15rem 0.3rem', width: '60px' }}
        />
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        Activa:
        <select
          value={enabled ? 'true' : 'false'}
          onChange={(e) => setEnabled(e.target.value === 'true')}
          style={{ padding: '0.15rem' }}
        >
          <option value="true">Sí</option>
          <option value="false">No</option>
        </select>
      </label>
      <button type="submit" style={{ padding: '0.15rem 0.5rem', fontSize: '0.85rem' }}>
        {initial ? 'Actualizar' : 'Crear'}
      </button>
      <button
        type="button"
        onClick={onCancel}
        style={{ padding: '0.15rem 0.5rem', fontSize: '0.85rem' }}
      >
        Cancelar
      </button>
    </form>
  );
}
