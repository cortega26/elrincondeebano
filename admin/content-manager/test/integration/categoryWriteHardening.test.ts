// Plan 317: endurecimiento de escrituras de taxonomía — preflight de DELETE,
// validación de PATCH (nav groups/subcategorías), conteo de productos y OG por
// slug. Todos los rechazos deben dejar los archivos intactos.
import { test, expect, describe, vi } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { writeFileSync, mkdirSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';
import { CREDENTIAL_HEADER } from '../../src/server/security/launchCredential.ts';

function credHeaders(app: FastifyInstance): Record<string, string> {
  const cred = (app as unknown as { launchCredential?: string }).launchCredential ?? '';
  return { [CREDENTIAL_HEADER]: cred };
}

function createTempDir(): string {
  const dir = resolve(tmpdir(), `cm-cat-hard-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(resolve(dir, 'data'), { recursive: true });
  return dir;
}

function product(name: string, category: string) {
  return {
    name,
    description: '',
    price: 1000,
    discount: 0,
    stock: true,
    category,
    image_path: '',
    image_avif_path: '',
    order: 0,
    is_archived: false,
    rev: 1,
    field_last_modified: {},
  };
}

function registryFixture(withSubcategory = false): Record<string, unknown> {
  return {
    rev: 5,
    nav_groups: [{ id: 'g1', display_name: { default: 'Despensa' }, active: true, sort_order: 0 }],
    categories: [
      {
        id: 'cat1',
        key: 'bebidas',
        slug: 'bebidas',
        display_name: { default: 'Bebidas' },
        nav_group: 'g1',
        sort_order: 0,
        active: true,
        ...(withSubcategory
          ? {
              subcategories: [
                {
                  id: 'sub-1',
                  title: 'Jugos',
                  product_key: 'jugos',
                  slug: 'jugos',
                  description: '',
                  order: 0,
                  enabled: true,
                },
              ],
            }
          : {}),
      },
      {
        id: 'cat2',
        key: 'snacks',
        slug: 'snacks',
        display_name: { default: 'Snacks' },
        sort_order: 1,
        active: true,
      },
    ],
  };
}

function setup(dir: string, options?: { subcategory?: boolean; products?: unknown[] }): void {
  writeFileSync(
    resolve(dir, 'data', 'category_registry.json'),
    JSON.stringify(registryFixture(options?.subcategory))
  );
  writeFileSync(
    resolve(dir, 'data', 'product_data.json'),
    JSON.stringify({
      version: 'test',
      last_updated: '2026-12-19T00:00:00.000Z',
      rev: 1,
      products: options?.products ?? [],
    })
  );
}

async function withApp(
  dir: string,
  fn: (app: FastifyInstance) => Promise<void>,
  enableWrites = true
): Promise<void> {
  const app = createApp({ repoRoot: dir, enableWrites, logger: false });
  await app.ready();
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

const readRegistryRaw = (dir: string): string =>
  readFileSync(resolve(dir, 'data', 'category_registry.json'), 'utf8');
const readCatalogRaw = (dir: string): string =>
  readFileSync(resolve(dir, 'data', 'product_data.json'), 'utf8');

describe('validación de escrituras de categorías y grupos', () => {
  test('POST /categories: nombre obligatorio y nav_group existente → 422 sin escribir', async () => {
    const dir = createTempDir();
    setup(dir);
    try {
      const registryBefore = readRegistryRaw(dir);
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const base = { id: 'cat3', key: 'nueva', slug: 'nueva', base_revision: 5 };

        const missingName = await app.inject({
          method: 'POST',
          url: '/api/v1/categories',
          headers: ch,
          payload: base,
        });
        expect(missingName.statusCode).toBe(422);
        expect(missingName.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');

        const blankName = await app.inject({
          method: 'POST',
          url: '/api/v1/categories',
          headers: ch,
          payload: { ...base, display_name: { default: '  ' } },
        });
        expect(blankName.statusCode).toBe(422);

        const badGroup = await app.inject({
          method: 'POST',
          url: '/api/v1/categories',
          headers: ch,
          payload: { ...base, display_name: { default: 'Nueva' }, nav_group: 'fantasma' },
        });
        expect(badGroup.statusCode).toBe(422);
        expect(readRegistryRaw(dir)).toBe(registryBefore);

        const sinGrupo = await app.inject({
          method: 'POST',
          url: '/api/v1/categories',
          headers: ch,
          payload: {
            ...base,
            display_name: { default: 'Nueva' },
            nav_group: '',
            description: 'Descripción',
            active: false,
          },
        });
        expect(sinGrupo.statusCode).toBe(201);
        const saved = JSON.parse(readRegistryRaw(dir)).categories.find(
          (c: { id: string }) => c.id === 'cat3'
        );
        expect(saved.nav_group).toBeUndefined();
        expect(saved.description).toBe('Descripción');
        expect(saved.active).toBe(false);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('PATCH /categories/:id valida nombre/grupo y permite limpiar nav_group con ""', async () => {
    const dir = createTempDir();
    setup(dir);
    try {
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const patch = (payload: Record<string, unknown>) =>
          app.inject({
            method: 'PATCH',
            url: '/api/v1/categories/cat1',
            headers: ch,
            payload: { base_revision: 5, ...payload },
          });

        expect((await patch({ display_name: { default: '' } })).statusCode).toBe(422);
        expect((await patch({ nav_group: 'fantasma' })).statusCode).toBe(422);
        expect(JSON.parse(readRegistryRaw(dir)).rev).toBe(5);

        const cleared = await patch({ nav_group: '' });
        expect(cleared.statusCode).toBe(200);
        const saved = JSON.parse(readRegistryRaw(dir)).categories.find(
          (c: { id: string }) => c.id === 'cat1'
        );
        expect(saved.nav_group).toBeUndefined();
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('PATCH /nav-groups/:id valida display_name/active/sort_order (400 sin escribir)', async () => {
    const dir = createTempDir();
    setup(dir);
    try {
      const registryBefore = readRegistryRaw(dir);
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const patch = (payload: Record<string, unknown>) =>
          app.inject({
            method: 'PATCH',
            url: '/api/v1/nav-groups/g1',
            headers: ch,
            payload: { base_revision: 5, ...payload },
          });

        const emptyName = await patch({ display_name: {} });
        expect(emptyName.statusCode).toBe(400);
        expect(emptyName.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');
        expect((await patch({ display_name: { default: '   ' } })).statusCode).toBe(400);
        expect((await patch({ active: 'sí' })).statusCode).toBe(400);
        expect((await patch({ sort_order: 1.5 })).statusCode).toBe(400);
        expect((await patch({ unknown: true })).statusCode).toBe(400);
        expect(readRegistryRaw(dir)).toBe(registryBefore);

        const ok = await patch({
          display_name: { default: 'Almacén' },
          active: false,
          sort_order: 3,
        });
        expect(ok.statusCode).toBe(200);
        const saved = JSON.parse(readRegistryRaw(dir)).nav_groups.find(
          (g: { id: string }) => g.id === 'g1'
        );
        expect(saved.display_name.default).toBe('Almacén');
        expect(saved.active).toBe(false);
        expect(saved.sort_order).toBe(3);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('POST /nav-groups rechaza display_name vacío con 422 y duplicados con 409', async () => {
    const dir = createTempDir();
    setup(dir);
    try {
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const empty = await app.inject({
          method: 'POST',
          url: '/api/v1/nav-groups',
          headers: ch,
          payload: { id: 'g2', display_name: { default: '' }, base_revision: 5 },
        });
        expect(empty.statusCode).toBe(422);

        const dup = await app.inject({
          method: 'POST',
          url: '/api/v1/nav-groups',
          headers: ch,
          payload: { id: 'g1', base_revision: 5 },
        });
        expect(dup.statusCode).toBe(409);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('PATCH subcategoría: id inmutable, campos desconocidos 400, permite description', async () => {
    const dir = createTempDir();
    setup(dir, { subcategory: true });
    try {
      const registryBefore = readRegistryRaw(dir);
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const patch = (payload: Record<string, unknown>) =>
          app.inject({
            method: 'PATCH',
            url: '/api/v1/categories/cat1/subcategories/sub-1',
            headers: ch,
            payload: { base_revision: 5, ...payload },
          });

        expect((await patch({ id: 'otro', title: 'X' })).statusCode).toBe(400);
        expect((await patch({ evil: true })).statusCode).toBe(400);
        expect((await patch({ order: 'primero' })).statusCode).toBe(400);
        expect(readRegistryRaw(dir)).toBe(registryBefore);

        const ok = await patch({
          id: 'sub-1',
          title: 'Jugos Naturales',
          description: 'Sin azúcar añadida',
          order: 20,
        });
        expect(ok.statusCode).toBe(200);
        const saved = JSON.parse(readRegistryRaw(dir)).categories[0].subcategories[0];
        expect(saved.id).toBe('sub-1');
        expect(saved.title).toBe('Jugos Naturales');
        expect(saved.description).toBe('Sin azúcar añadida');
        expect(saved.order).toBe(20);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('batch-update: conflicto de key/slug en reemplazo es 409 y no deja cambios', async () => {
    const dir = createTempDir();
    setup(dir);
    try {
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const before = readRegistryRaw(dir);
        const conflict = await app.inject({
          method: 'POST',
          url: '/api/v1/categories/batch-update',
          headers: ch,
          payload: {
            command_id: 'batch-replace-conflict',
            base_revision: 5,
            ops: [
              {
                type: 'upsert',
                category: {
                  id: 'cat1',
                  key: 'snacks',
                  slug: 'bebidas',
                  display_name: { default: 'Bebidas' },
                },
              },
            ],
          },
        });
        expect(conflict.statusCode).toBe(409);
        expect(readRegistryRaw(dir)).toBe(before);

        // Conflicto dentro del mismo lote (secuencial sobre el clon).
        const sameBatch = await app.inject({
          method: 'POST',
          url: '/api/v1/categories/batch-update',
          headers: ch,
          payload: {
            command_id: 'batch-same-conflict',
            base_revision: 5,
            ops: [
              {
                type: 'upsert',
                category: {
                  id: 'nueva-1',
                  key: 'colision',
                  slug: 'colision-1',
                  display_name: { default: 'Nueva 1' },
                },
              },
              {
                type: 'upsert',
                category: {
                  id: 'nueva-2',
                  key: 'colision',
                  slug: 'colision-2',
                  display_name: { default: 'Nueva 2' },
                },
              },
            ],
          },
        });
        expect(sameBatch.statusCode).toBe(409);
        expect(readRegistryRaw(dir)).toBe(before);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('DELETE /categories/:id: preflight y consistencia', () => {
  test('404 → 422 → 409 stale → 409 en uso, sin tocar productos ni registro', async () => {
    const dir = createTempDir();
    setup(dir, { products: [product('Agua', 'bebidas')] });
    try {
      const registryBefore = readRegistryRaw(dir);
      const catalogBefore = readCatalogRaw(dir);
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const del = (id: string, payload: Record<string, unknown>) =>
          app.inject({
            method: 'DELETE',
            url: `/api/v1/categories/${id}`,
            headers: ch,
            payload,
          });

        const missing = await del('fantasma', { base_revision: 999 });
        expect(missing.statusCode).toBe(404);

        const badTarget = await del('cat1', { reassign_to: 'fantasma', base_revision: 999 });
        expect(badTarget.statusCode).toBe(422);
        expect(badTarget.json<{ error: { code: string } }>().error.code).toBe(
          'REASSIGN_TARGET_NOT_FOUND'
        );

        const stale = await del('cat1', { reassign_to: 'cat2', base_revision: 999 });
        expect(stale.statusCode).toBe(409);
        expect(stale.json<{ error: { code: string } }>().error.code).toBe('CONFLICT');

        const inUse = await del('cat1', { base_revision: 5 });
        expect(inUse.statusCode).toBe(409);
        expect(inUse.json<{ error: { code: string } }>().error.code).toBe('CATEGORY_IN_USE');

        expect(readCatalogRaw(dir)).toBe(catalogBefore);
        expect(readRegistryRaw(dir)).toBe(registryBefore);

        const ok = await del('cat1', { reassign_to: 'cat2', base_revision: 5 });
        expect(ok.statusCode).toBe(200);
        const catalog = JSON.parse(readCatalogRaw(dir));
        expect(catalog.products[0].category).toBe('snacks');
        const registry = JSON.parse(readRegistryRaw(dir));
        expect(registry.categories.some((c: { id: string }) => c.id === 'cat1')).toBe(false);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('el OG de borrado usa el slug (no el id) cuando difieren', async () => {
    const dir = createTempDir();
    mkdirSync(resolve(dir, 'data'), { recursive: true });
    writeFileSync(
      resolve(dir, 'data', 'category_registry.json'),
      JSON.stringify({
        rev: 5,
        nav_groups: [],
        categories: [
          {
            id: 'e',
            key: 'electronicos',
            slug: 'electronicos',
            display_name: { default: 'Electrónicos' },
          },
        ],
      })
    );
    writeFileSync(
      resolve(dir, 'data', 'product_data.json'),
      JSON.stringify({
        version: 'test',
        last_updated: '2026-12-19T00:00:00.000Z',
        rev: 1,
        products: [],
      })
    );
    try {
      await withApp(dir, async (app) => {
        const res = await app.inject({
          method: 'DELETE',
          url: '/api/v1/categories/e',
          headers: credHeaders(app),
          payload: { base_revision: 5 },
        });
        expect(res.statusCode).toBe(200);

        const intentsDir = resolve(dir, 'data', 'media-intents');
        let intent: {
          type?: string;
          status?: string;
          category_slug?: string;
          target_path?: string;
        } = {};
        await vi.waitFor(
          () => {
            const files = existsSync(intentsDir)
              ? readdirSync(intentsDir).filter((f) => f.endsWith('.json'))
              : [];
            expect(files.length).toBeGreaterThan(0);
            intent = JSON.parse(readFileSync(resolve(intentsDir, files[0]), 'utf8'));
            expect(['applied', 'failed']).toContain(intent.status);
          },
          { timeout: 10000, interval: 50 }
        );
        expect(intent.type).toBe('og-delete');
        expect(intent.category_slug).toBe('electronicos');
        expect(intent.target_path).toContain('electronicos');
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('borrar origen y destino en paralelo nunca deja productos colgando', async () => {
    const dir = createTempDir();
    setup(dir, { products: [product('Agua', 'bebidas')] });
    try {
      await withApp(dir, async (app) => {
        const ch = credHeaders(app);
        const [a, b] = await Promise.all([
          app.inject({
            method: 'DELETE',
            url: '/api/v1/categories/cat1',
            headers: ch,
            payload: { reassign_to: 'cat2', base_revision: 5 },
          }),
          app.inject({
            method: 'DELETE',
            url: '/api/v1/categories/cat2',
            headers: ch,
            payload: { base_revision: 5 },
          }),
        ]);
        // Serializado por el lock de taxonomía: un borrado gana y el otro
        // falla con 422 (destino desaparecido) o 409 (revisión stale).
        const statuses = [a.statusCode, b.statusCode];
        expect(statuses.filter((s) => s === 200)).toHaveLength(1);
        expect(statuses.every((s) => s === 200 || s === 409 || s === 422)).toBe(true);

        const registry = JSON.parse(readRegistryRaw(dir));
        const catalog = JSON.parse(readCatalogRaw(dir));
        const keys = new Set(
          registry.categories.map((c: { key: string }) => c.key.trim().toLowerCase())
        );
        expect(keys.has(catalog.products[0].category.trim().toLowerCase())).toBe(true);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('GET /categories: product_counts best-effort', () => {
  test('cuenta por clave sin distinguir mayúsculas/espacios e incluye ceros', async () => {
    const dir = createTempDir();
    setup(dir, {
      products: [product('Agua', 'Bebidas'), product('Jugo', ' bebidas ')],
    });
    try {
      await withApp(dir, async (app) => {
        const res = await app.inject({ method: 'GET', url: '/api/v1/categories' });
        expect(res.statusCode).toBe(200);
        expect(res.json<{ product_counts: Record<string, number> }>().product_counts).toEqual({
          cat1: 2,
          cat2: 0,
        });
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('un catálogo ausente no rompe el listado (product_counts vacío)', async () => {
    const dir = createTempDir();
    writeFileSync(
      resolve(dir, 'data', 'category_registry.json'),
      JSON.stringify(registryFixture())
    );
    try {
      await withApp(dir, async (app) => {
        const res = await app.inject({ method: 'GET', url: '/api/v1/categories' });
        expect(res.statusCode).toBe(200);
        expect(res.json<{ product_counts: Record<string, number> }>().product_counts).toEqual({});
        expect(res.json<{ categories: unknown[] }>().categories).toHaveLength(2);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
