// Plan 316: `product.category` referencia la CLAVE de la categoría. Ninguna
// operación del admin puede dejar productos apuntando a una clave que ya no
// existe (el build falla con "references unknown category" y el sitio no se
// despliega). Caso real: SnacksDulces → FrutosSecos por edición in situ.
import { test, expect, describe } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';
import { CREDENTIAL_HEADER } from '../../src/server/security/launchCredential.ts';
import {
  countProductsUsingKey,
  productsUsingKey,
} from '../../src/domain/categories/categoryService.ts';

describe('productsUsingKey / countProductsUsingKey', () => {
  const products = [
    { category: 'SnacksDulces' },
    { category: ' snacksdulces ' },
    { category: 'Otra' },
    {},
  ];

  test('compara por clave sin distinguir mayúsculas ni espacios (regla del build)', () => {
    expect(countProductsUsingKey(products, 'SnacksDulces')).toBe(2);
    expect(productsUsingKey(products, 'snacksdulces')).toHaveLength(2);
  });

  test('una clave vacía no coincide con nada', () => {
    expect(countProductsUsingKey(products, '')).toBe(0);
    expect(countProductsUsingKey(products, '   ')).toBe(0);
  });
});

function credHeaders(app: FastifyInstance): Record<string, string> {
  const cred = (app as unknown as { launchCredential?: string }).launchCredential;
  return { [CREDENTIAL_HEADER]: typeof cred === 'string' ? cred : '' };
}

function category(id: string, key: string, order: number): Record<string, unknown> {
  return {
    id,
    key,
    slug: key.toLowerCase(),
    display_name: { default: key },
    nav_group: 'g1',
    sort_order: order,
  };
}

function setup(dir: string): void {
  mkdirSync(resolve(dir, 'data'), { recursive: true });
  writeFileSync(
    resolve(dir, 'data', 'category_registry.json'),
    JSON.stringify({
      rev: 5,
      nav_groups: [{ id: 'g1', sort_order: 0 }],
      categories: [
        // id ≠ clave, como en el catálogo real (snacksdulces / SnacksDulces).
        category('snacksdulces', 'SnacksDulces', 0),
        category('vacia', 'Vacia', 1),
        category('destino', 'Destino', 2),
      ],
    })
  );
  writeFileSync(
    resolve(dir, 'data', 'product_data.json'),
    JSON.stringify({
      version: 'test',
      last_updated: '2026-12-19T00:00:00.000Z',
      rev: 1,
      products: [
        {
          name: 'Galletas',
          description: '',
          price: 1000,
          discount: 0,
          stock: true,
          category: 'SnacksDulces',
          image_path: '',
          image_avif_path: '',
          order: 0,
          is_archived: false,
          rev: 1,
          field_last_modified: {},
        },
      ],
    })
  );
}

async function withApp(fn: (app: FastifyInstance, dir: string) => Promise<void>): Promise<void> {
  const dir = resolve(tmpdir(), `cm-cat-key-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      await fn(app, dir);
    } finally {
      await app.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Registry = { categories: Array<{ id: string; key: string; slug: string }> };
const readRegistry = (dir: string): Registry =>
  JSON.parse(readFileSync(resolve(dir, 'data', 'category_registry.json'), 'utf8'));

async function patch(
  app: FastifyInstance,
  id: string,
  payload: Record<string, unknown>
): Promise<{ status: number; code?: string }> {
  const res = await app.inject({
    method: 'PATCH',
    url: `/api/v1/categories/${id}`,
    headers: credHeaders(app),
    payload: { base_revision: 5, ...payload },
  });
  return { status: res.statusCode, code: res.json<{ error?: { code?: string } }>().error?.code };
}

describe('PATCH /categories/:id no cambia la clave de una categoría en uso', () => {
  test('cambiar la clave con productos usándola → 409 y el registro no cambia', async () => {
    await withApp(async (app, dir) => {
      const res = await patch(app, 'snacksdulces', { key: 'FrutosSecos', slug: 'frutossecos' });
      expect(res.status).toBe(409);
      const cat = readRegistry(dir).categories.find((c) => c.id === 'snacksdulces');
      expect(cat?.key).toBe('SnacksDulces');
      expect(cat?.slug).toBe('snacksdulces');
    });
  });

  test('cambiar la clave de una categoría sin productos sigue permitido', async () => {
    await withApp(async (app, dir) => {
      const res = await patch(app, 'vacia', { key: 'VaciaNueva' });
      expect(res.status).toBe(200);
      expect(readRegistry(dir).categories.find((c) => c.id === 'vacia')?.key).toBe('VaciaNueva');
    });
  });

  test('editar nombre/orden de una categoría en uso sigue permitido', async () => {
    await withApp(async (app) => {
      const res = await patch(app, 'snacksdulces', {
        display_name: { default: 'Snacks y Dulces' },
        sort_order: 7,
      });
      expect(res.status).toBe(200);
    });
  });

  test('reenviar la MISMA clave (la UI antigua lo hacía) no cuenta como cambio', async () => {
    await withApp(async (app) => {
      const res = await patch(app, 'snacksdulces', {
        key: 'SnacksDulces',
        display_name: { default: 'Snacks Dulces' },
      });
      expect(res.status).toBe(200);
    });
  });
});

describe('borrado y reasignación usan la CLAVE, no el id', () => {
  test('DELETE de una categoría en uso con id ≠ clave → 409 CATEGORY_IN_USE', async () => {
    await withApp(async (app, dir) => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/categories/snacksdulces',
        headers: credHeaders(app),
        payload: { base_revision: 5 },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json<{ error: { code: string } }>().error.code).toBe('CATEGORY_IN_USE');
      expect(readRegistry(dir).categories.some((c) => c.id === 'snacksdulces')).toBe(true);
    });
  });

  test('reasignar al borrar escribe la CLAVE de la categoría destino', async () => {
    await withApp(async (app, dir) => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/categories/snacksdulces',
        headers: credHeaders(app),
        payload: { reassign_to: 'destino', base_revision: 5 },
      });
      expect(res.statusCode).toBe(200);
      const catalog = JSON.parse(readFileSync(resolve(dir, 'data', 'product_data.json'), 'utf8'));
      expect(catalog.products[0].category).toBe('Destino'); // clave, no el id `destino`
    });
  });

  test('el borrado por lote también cuenta por clave', async () => {
    await withApp(async (app) => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/categories/batch-update',
        headers: credHeaders(app),
        payload: {
          command_id: 'batch-del-in-use',
          base_revision: 5,
          ops: [{ type: 'delete', category: { id: 'snacksdulces' } }],
        },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json<{ error: { code: string } }>().error.code).toBe('CATEGORY_IN_USE');
    });
  });

  test('deshacer/rehacer (upsert por lote) no puede cambiar la clave de una categoría en uso', async () => {
    await withApp(async (app) => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/categories/batch-update',
        headers: credHeaders(app),
        payload: {
          command_id: 'batch-rekey',
          base_revision: 5,
          ops: [{ type: 'upsert', category: category('snacksdulces', 'FrutosSecos', 0) }],
        },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json<{ error: { code: string } }>().error.code).toBe('CATEGORY_KEY_IN_USE');
    });
  });
});
