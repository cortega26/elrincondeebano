// Plan 315 (fase 2): el servidor decide la carpeta de la foto según la
// categoría — ninguna subida nueva cae en assets/images/web/.
import { test, expect, describe } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { CREDENTIAL_HEADER } from '../../src/server/security/launchCredential.ts';
import {
  imageDirForCategory,
  resolveMediaPlacement,
  LEGACY_IMAGE_DIRS,
} from '../../src/server/services/mediaPlacement.ts';
import type { FastifyInstance } from 'fastify';

describe('imageDirForCategory', () => {
  test('usa el slug por defecto', () => {
    expect(imageDirForCategory('FrutosSecos', 'frutossecos')).toBe('frutossecos');
    expect(imageDirForCategory('Lacteos', 'lacteos')).toBe('lacteos');
  });

  test.each([
    ['Carnesyembutidos', 'carnesyembutidos', 'carnes_y_embutidos'],
    ['Limpiezayaseo', 'limpiezayaseo', 'limpieza_y_aseo'],
    ['SnacksDulces', 'snacksdulces', 'snacks_dulces'],
    ['SnacksSalados', 'snackssalados', 'snacks_salados'],
  ])('mantiene la carpeta histórica de %s', (key, slug, dir) => {
    expect(imageDirForCategory(key, slug)).toBe(dir);
    expect(LEGACY_IMAGE_DIRS[key]).toBe(dir);
  });

  test.each(['..', 'a.b', '-x', '', 'a/b', '../etc'])('rechaza el slug inseguro %j', (slug) => {
    expect(imageDirForCategory('Otra', slug)).toBeNull();
  });
});

describe('resolveMediaPlacement', () => {
  const lookups = {
    categoryOfProduct: (id: string) => (id === 'p-1' ? 'FrutosSecos' : undefined),
    slugOfCategory: (key: string) =>
      key.toLowerCase() === 'frutossecos' ? { key: 'FrutosSecos', slug: 'frutossecos' } : undefined,
  };

  test('categoría explícita reubica y conserva solo el nombre de archivo', () => {
    expect(
      resolveMediaPlacement(
        'assets/images/web/../x/pistacho.jpg',
        { categoryKey: 'frutossecos' },
        lookups
      )
    ).toEqual({ ok: true, targetPath: 'assets/images/frutossecos/pistacho.jpg', placed: true });
  });

  test('sin categoría explícita deriva la del producto', () => {
    expect(resolveMediaPlacement('assets/images/a.png', { productId: 'p-1' }, lookups)).toEqual({
      ok: true,
      targetPath: 'assets/images/frutossecos/a.png',
      placed: true,
    });
  });

  test('categoría explícita desconocida es error; derivada desconocida respeta la ruta', () => {
    expect(
      resolveMediaPlacement('assets/images/a.png', { categoryKey: 'Nope' }, lookups)
    ).toMatchObject({
      ok: false,
    });
    expect(resolveMediaPlacement('assets/images/a.png', { productId: 'zzz' }, lookups)).toEqual({
      ok: true,
      targetPath: 'assets/images/a.png',
      placed: false,
    });
  });

  test('sin categoría ni producto respeta la ruta del operador', () => {
    expect(resolveMediaPlacement('assets/images/custom/a.png', {}, lookups)).toEqual({
      ok: true,
      targetPath: 'assets/images/custom/a.png',
      placed: false,
    });
  });
});

// ── integración: POST /media/intents ────────────────────────────────────────

function category(key: string, slug: string, order: number): Record<string, unknown> {
  return {
    id: key.toLowerCase(),
    key,
    slug,
    display_name: { default: key },
    nav_group: 'varios',
    active: true,
    sort_order: order,
    description: '',
    subcategories: [],
  };
}

function setup(dir: string): void {
  const dataDir = resolve(dir, 'data');
  const astroDataDir = resolve(dir, 'astro-poc', 'src', 'data');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(astroDataDir, { recursive: true });
  mkdirSync(resolve(dir, 'assets', 'images'), { recursive: true });
  writeFileSync(
    resolve(dataDir, 'product_data.json'),
    JSON.stringify({
      version: 'test',
      last_updated: '',
      rev: 1,
      products: [
        {
          id: 'm-1',
          name: 'Pistacho',
          description: '',
          price: 500,
          discount: 0,
          stock: true,
          category: 'FrutosSecos',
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
  writeFileSync(
    resolve(dataDir, 'category_registry.json'),
    JSON.stringify({
      nav_groups: [],
      categories: [
        category('FrutosSecos', 'frutossecos', 1),
        category('SnacksDulces', 'snacksdulces', 2),
      ],
    })
  );
  writeFileSync(
    resolve(astroDataDir, 'storefront-experience.json'),
    JSON.stringify({
      trustBar: { highlights: [], statusItems: [] },
      home: {
        primaryCategories: [],
        secondaryCategories: [],
        fallbackQuickPicks: [],
        featuredStaples: [],
      },
      bundles: [],
      companionRules: [],
    })
  );
}

async function withApp(fn: (app: FastifyInstance) => Promise<void>): Promise<void> {
  const dir = resolve(
    tmpdir(),
    `cm-placement-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      await fn(app);
    } finally {
      await app.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function createIntent(
  app: FastifyInstance,
  body: Record<string, unknown>
): Promise<{ status: number; json: { target_path?: string; error?: { code?: string } } }> {
  const cred = (app as unknown as Record<string, unknown>).launchCredential;
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/media/intents',
    headers: { [CREDENTIAL_HEADER]: typeof cred === 'string' ? cred : '' },
    payload: body,
  });
  return { status: res.statusCode, json: res.json() };
}

describe('POST /media/intents coloca por categoría', () => {
  test('category_key explícita → carpeta de la categoría (sin web/)', async () => {
    await withApp(async (app) => {
      const res = await createIntent(app, {
        type: 'variant',
        target_path: 'assets/images/pistacho.jpg',
        category_key: 'FrutosSecos',
      });
      expect(res.status).toBe(201);
      expect(res.json.target_path).toBe('assets/images/frutossecos/pistacho.jpg');
    });
  });

  test('categoría heredada usa su carpeta histórica', async () => {
    await withApp(async (app) => {
      const res = await createIntent(app, {
        type: 'avif',
        target_path: 'assets/images/web/oreo.png',
        category_key: 'SnacksDulces',
      });
      expect(res.json.target_path).toBe('assets/images/snacks_dulces/oreo.png');
    });
  });

  test('sin category_key deriva la categoría del product_id', async () => {
    await withApp(async (app) => {
      const res = await createIntent(app, {
        type: 'avif',
        target_path: 'assets/images/web/pistacho.jpg',
        product_id: 'm-1',
      });
      expect(res.json.target_path).toBe('assets/images/frutossecos/pistacho.jpg');
    });
  });

  test('category_key desconocida → 422 y no se crea el intent', async () => {
    await withApp(async (app) => {
      const res = await createIntent(app, {
        type: 'variant',
        target_path: 'assets/images/x.jpg',
        category_key: 'NoExiste',
      });
      expect(res.status).toBe(422);
      expect(res.json.error?.code).toBe('VALIDATION_ERROR');
    });
  });

  test('sin categoría ni producto se respeta la ruta del operador', async () => {
    await withApp(async (app) => {
      const res = await createIntent(app, {
        type: 'variant',
        target_path: 'assets/images/custom/x.jpg',
      });
      expect(res.json.target_path).toBe('assets/images/custom/x.jpg');
    });
  });

  test('los intents og no se reubican', async () => {
    await withApp(async (app) => {
      const res = await createIntent(app, {
        type: 'og',
        target_path: 'assets/images/og/categories/frutossecos.png',
        category_slug: 'frutossecos',
        category_key: 'FrutosSecos',
      });
      expect(res.json.target_path).toBe('assets/images/og/categories/frutossecos.png');
    });
  });
});
