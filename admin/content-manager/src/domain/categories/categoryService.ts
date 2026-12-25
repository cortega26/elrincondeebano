import type {
  CategoryRegistry,
  CategoryRecord,
  NavGroupRecord,
} from '../../shared/schemas/category.ts';
import { categoryRecordSchema, navGroupRecordSchema } from '../../shared/schemas/category.ts';

export interface CreateCategoryInput {
  id: string;
  key: string;
  slug: string;
  display_name?: { default?: string };
  nav_group?: string;
  description?: string;
  sort_order?: number;
  active?: boolean;
}

export interface CreateNavGroupInput {
  id: string;
  display_name?: { default?: string };
  sort_order?: number;
  active?: boolean;
}

// Plan 094: typed error codes — routes map code → HTTP status, never
// string-matching messages.
export type CategoryServiceErrorCode = 'NOT_FOUND' | 'CONFLICT' | 'VALIDATION_ERROR';

export interface CategoryServiceResult {
  ok: boolean;
  error?: string;
  code?: CategoryServiceErrorCode;
}

// Plan 316: la referencia producto → categoría es por CLAVE (`product.category`)
// y se compara sin distinguir mayúsculas, igual que el validador del build
// (tools/validate-category-registry.js). Una sola definición para contar uso.
export function productsUsingKey<T extends { category?: string }>(
  products: ReadonlyArray<T>,
  key: string
): T[] {
  const needle = key.trim().toLowerCase();
  if (!needle) return [];
  return products.filter((p) => (p.category ?? '').trim().toLowerCase() === needle);
}

export function countProductsUsingKey(
  products: ReadonlyArray<{ category?: string }>,
  key: string
): number {
  return productsUsingKey(products, key).length;
}

// Plan 317: las escrituras directas del admin deben cumplir lo que exige el
// validador del build (display_name.default no vacío y nav_group existente).
// La lectura de registros históricos sigue siendo permisiva vía schema.
function normalizeDisplayName(
  value: { default?: string } | undefined,
  required: boolean
): { ok: true; value?: { default: string } } | { ok: false; error: string } {
  if (value === undefined) {
    return required
      ? { ok: false, error: 'El nombre visible de la categoría es obligatorio' }
      : { ok: true };
  }
  const defaultName = value?.default;
  if (typeof defaultName !== 'string' || !defaultName.trim()) {
    return { ok: false, error: 'El nombre visible de la categoría es obligatorio' };
  }
  return { ok: true, value: { default: defaultName.trim() } };
}

function normalizeNavGroup(
  registry: CategoryRegistry,
  value: unknown
): { ok: true; value?: string } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true };
  if (typeof value !== 'string') {
    return { ok: false, error: 'El grupo de navegación debe ser texto' };
  }
  const trimmed = value.trim();
  if (!trimmed) return { ok: true }; // Vacío/omitido = «Sin grupo»
  const exists = (registry.nav_groups ?? []).some((g) => g.id === trimmed);
  if (!exists) {
    return { ok: false, error: `El grupo de navegación "${trimmed}" no existe` };
  }
  return { ok: true, value: trimmed };
}

export class CategoryService {
  create(
    registry: CategoryRegistry,
    input: CreateCategoryInput
  ): CategoryServiceResult & { category?: CategoryRecord } {
    const categories = registry.categories ?? [];

    if (categories.some((c) => c.id === input.id)) {
      return { ok: false, code: 'CONFLICT', error: `Category "${input.id}" already exists` };
    }
    if (categories.some((c) => c.key === input.key)) {
      return { ok: false, code: 'CONFLICT', error: `Category key "${input.key}" already exists` };
    }
    if (categories.some((c) => c.slug === input.slug)) {
      return { ok: false, code: 'CONFLICT', error: `Category slug "${input.slug}" already exists` };
    }

    const displayName = normalizeDisplayName(input.display_name, true);
    if (!displayName.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: displayName.error };
    }
    const navGroup = normalizeNavGroup(registry, input.nav_group);
    if (!navGroup.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: navGroup.error };
    }

    const category: CategoryRecord = {
      id: input.id,
      key: input.key,
      slug: input.slug,
      display_name: displayName.value,
      ...(navGroup.value ? { nav_group: navGroup.value } : {}),
      description: input.description,
      sort_order: input.sort_order ?? categories.length,
      active: input.active ?? true,
    };

    const result = categoryRecordSchema.safeParse(category);
    if (!result.success) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: result.error.issues.map((i) => i.message).join('; '),
      };
    }

    registry.categories = [...categories, result.data];
    return { ok: true, category: result.data };
  }

  // Plan 127 F2.1: create-or-replace by id — the undo path for category
  // operations (restore a deleted record, revert an edit in place).
  upsert(
    registry: CategoryRegistry,
    category: CategoryRecord
  ): CategoryServiceResult & { category?: CategoryRecord } {
    const parsed = categoryRecordSchema.safeParse(category);
    if (!parsed.success) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: parsed.error.issues.map((i) => i.message).join('; '),
      };
    }
    const displayName = normalizeDisplayName(parsed.data.display_name, true);
    if (!displayName.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: displayName.error };
    }
    const navGroup = normalizeNavGroup(registry, parsed.data.nav_group);
    if (!navGroup.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: navGroup.error };
    }
    const next: CategoryRecord = {
      ...parsed.data,
      display_name: displayName.value,
    };
    if (!navGroup.value) delete next.nav_group;

    const categories = registry.categories ?? [];
    const idx = categories.findIndex((c) => c.id === next.id);
    // Plan 317: la unicidad de key/slug también aplica al reemplazar por id
    // (antes solo se revisaba al insertar). Excluye el mismo id.
    if (categories.some((c) => c.id !== next.id && c.key === next.key)) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Category key "${next.key}" already in use`,
      };
    }
    if (categories.some((c) => c.id !== next.id && c.slug === next.slug)) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Category slug "${next.slug}" already in use`,
      };
    }
    if (idx === -1) {
      registry.categories = [...categories, next];
    } else {
      registry.categories = categories.map((c) => (c.id === next.id ? next : c));
    }
    return { ok: true, category: next };
  }

  edit(
    registry: CategoryRegistry,
    id: string,
    changes: Partial<CreateCategoryInput>,
    productsUsingKey = 0
  ): CategoryServiceResult & { category?: CategoryRecord } {
    const categories = registry.categories ?? [];
    const idx = categories.findIndex((c) => c.id === id);
    if (idx === -1) {
      return { ok: false, code: 'NOT_FOUND', error: `Category "${id}" not found` };
    }

    const existing = categories[idx];

    // Plan 316: la clave es la llave foránea de los productos. Cambiarla con
    // productos usándola deja el catálogo apuntando a una categoría que ya no
    // existe y el build falla ("references unknown category"). Se rechaza en
    // vez de reescribir productos en silencio.
    if (changes.key && changes.key !== existing.key && productsUsingKey > 0) {
      return {
        ok: false,
        code: 'CONFLICT',
        error:
          `La clave "${existing.key}" está en uso por ${productsUsingKey} producto(s) y no puede ` +
          'cambiarse. Crea una categoría nueva y reasigna los productos, o conserva la clave.',
      };
    }

    if (
      changes.key &&
      changes.key !== existing.key &&
      categories.some((c) => c.key === changes.key)
    ) {
      return { ok: false, code: 'CONFLICT', error: `Category key "${changes.key}" already in use` };
    }
    if (
      changes.slug &&
      changes.slug !== existing.slug &&
      categories.some((c) => c.slug === changes.slug)
    ) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Category slug "${changes.slug}" already in use`,
      };
    }

    const displayName: ReturnType<typeof normalizeDisplayName> =
      changes.display_name !== undefined
        ? normalizeDisplayName(changes.display_name, true)
        : { ok: true };
    if (!displayName.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: displayName.error };
    }
    const navGroup: ReturnType<typeof normalizeNavGroup> =
      changes.nav_group !== undefined
        ? normalizeNavGroup(registry, changes.nav_group)
        : { ok: true };
    if (!navGroup.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: navGroup.error };
    }

    const updated: CategoryRecord = {
      ...existing,
      ...(changes.key && { key: changes.key }),
      ...(changes.slug && { slug: changes.slug }),
      ...(displayName.value !== undefined && { display_name: displayName.value }),
      ...(changes.description !== undefined && { description: changes.description }),
      ...(changes.sort_order !== undefined && { sort_order: changes.sort_order }),
      ...(changes.active !== undefined && { active: changes.active }),
    };
    if (changes.nav_group !== undefined) {
      if (navGroup.value) updated.nav_group = navGroup.value;
      else delete updated.nav_group;
    }

    const result = categoryRecordSchema.safeParse(updated);
    if (!result.success) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: result.error.issues.map((i) => i.message).join('; '),
      };
    }

    registry.categories = registry.categories!.map((c) => (c.id === id ? result.data : c));
    return { ok: true, category: result.data };
  }

  remove(
    registry: CategoryRegistry,
    id: string,
    productsUsingCategory: number
  ): CategoryServiceResult {
    if (productsUsingCategory > 0) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Category is in use by ${productsUsingCategory} products. Reassign them first.`,
      };
    }

    const categories = registry.categories ?? [];
    const idx = categories.findIndex((c) => c.id === id);
    if (idx === -1) {
      return { ok: false, code: 'NOT_FOUND', error: `Category "${id}" not found` };
    }

    registry.categories = categories.filter((c) => c.id !== id);
    return { ok: true };
  }

  reorder(registry: CategoryRegistry, orderedIds: string[]): CategoryServiceResult {
    const categories = registry.categories ?? [];
    for (let i = 0; i < orderedIds.length; i++) {
      const cat = categories.find((c) => c.id === orderedIds[i]);
      if (cat) {
        cat.sort_order = i;
      }
    }
    return { ok: true };
  }

  addNavGroup(
    registry: CategoryRegistry,
    input: CreateNavGroupInput
  ): CategoryServiceResult & { group?: NavGroupRecord } {
    const groups = registry.nav_groups ?? [];
    if (groups.some((g) => g.id === input.id)) {
      return { ok: false, code: 'CONFLICT', error: `Nav group "${input.id}" already exists` };
    }

    const displayName: ReturnType<typeof normalizeDisplayName> =
      input.display_name !== undefined
        ? normalizeDisplayName(input.display_name, true)
        : { ok: true };
    if (!displayName.ok) {
      return { ok: false, code: 'VALIDATION_ERROR', error: displayName.error };
    }

    const group: NavGroupRecord = {
      id: input.id,
      ...(displayName.value !== undefined && { display_name: displayName.value }),
      sort_order: input.sort_order ?? groups.length,
      active: input.active ?? true,
    };

    const result = navGroupRecordSchema.safeParse(group);
    if (!result.success) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        error: result.error.issues.map((i) => i.message).join('; '),
      };
    }

    registry.nav_groups = [...groups, result.data];
    return { ok: true, group: result.data };
  }

  removeNavGroup(registry: CategoryRegistry, id: string): CategoryServiceResult {
    const groups = registry.nav_groups ?? [];
    if (!groups.some((g) => g.id === id)) {
      return { ok: false, code: 'NOT_FOUND', error: `Nav group "${id}" not found` };
    }

    const categoriesInGroup = (registry.categories ?? []).filter((c) => c.nav_group === id);
    if (categoriesInGroup.length > 0) {
      return {
        ok: false,
        code: 'CONFLICT',
        error: `Nav group has ${categoriesInGroup.length} categories. Reassign them first.`,
      };
    }

    registry.nav_groups = groups.filter((g) => g.id !== id);
    return { ok: true };
  }
}
