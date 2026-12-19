// Plan 176: media apply output guards — empty outputs must 422 before the
// product reference is touched (never link to a never-promoted file), and
// multi-output intents are rejected (mediaJobs produces exactly one output
// on success). Rollback pairing itself is pinned by the existing async
// mediaWorkbench suite, which must stay green.
import { test, expect, vi, afterEach } from 'vitest';
import { createApp } from '../../src/server/app.ts';
import { writeFileSync, mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { CREDENTIAL_HEADER } from '../../src/server/security/launchCredential.ts';
import { MediaIntentRepository } from '../../src/server/repositories/mediaIntentRepository.ts';
import { ProductRepository } from '../../src/server/repositories/productRepository.ts';
import type { FastifyInstance } from 'fastify';

afterEach(() => {
  vi.restoreAllMocks();
});

function getCredential(app: FastifyInstance): string {
  const cred = (app as unknown as Record<string, unknown>).launchCredential;
  return typeof cred === 'string' ? cred : '';
}

function headers(app: FastifyInstance): Record<string, string> {
  return { [CREDENTIAL_HEADER]: getCredential(app) };
}

function createTempDir(): string {
  return resolve(
    tmpdir(),
    `cm-media-apply-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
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
      rev: 4,
      products: [
        {
          id: 'm-1',
          name: 'Media Product',
          description: '',
          price: 500,
          discount: 0,
          stock: true,
          category: 'x',
          image_path: '',
          image_avif_path: '',
          order: 0,
          is_archived: false,
          rev: 4,
          field_last_modified: {},
        },
      ],
    })
  );
  writeFileSync(
    resolve(dataDir, 'category_registry.json'),
    JSON.stringify({ nav_groups: [], categories: [] })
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

function cleanup(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

function craftIntent(
  dir: string,
  id: string,
  outputs: string[],
  type = 'variant',
  targetPath = 'assets/images/p1.webp'
): void {
  mkdirSync(resolve(dir, 'data', 'media-intents'), { recursive: true });
  writeFileSync(
    resolve(dir, 'data', 'media-intents', `${id}.json`),
    JSON.stringify({
      version: 1,
      id,
      type,
      status: 'succeeded',
      target_path: targetPath,
      product_id: 'm-1',
      outputs,
      progress: 100,
      errors: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    })
  );
}

async function revision(app: FastifyInstance): Promise<number> {
  const res = await app.inject({
    method: 'GET',
    url: '/api/v1/products/revision',
    headers: headers(app),
  });
  return res.json().rev as number;
}

async function productImage(app: FastifyInstance): Promise<string> {
  const res = await app.inject({
    method: 'GET',
    url: '/api/v1/products/m-1',
    headers: headers(app),
  });
  return res.json().image_path as string;
}

test('apply with empty outputs is rejected before touching the catalog', async () => {
  const dir = createTempDir();
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      craftIntent(dir, 'intent-test-empty', []);
      const revBefore = await revision(app);

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/media/intents/intent-test-empty/apply',
        headers: headers(app),
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('MISSING_OUTPUT');

      expect(await revision(app)).toBe(revBefore);
      expect(await productImage(app)).toBe('');
    } finally {
      await app.close();
    }
  } finally {
    cleanup(dir);
  }
});

test('apply with multiple outputs is rejected as a contract violation', async () => {
  const dir = createTempDir();
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      craftIntent(dir, 'intent-test-multi', ['/staging/a.webp', '/staging/b.webp']);
      const revBefore = await revision(app);

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/media/intents/intent-test-multi/apply',
        headers: headers(app),
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('MULTIPLE_OUTPUTS');

      expect(await revision(app)).toBe(revBefore);
      expect(await productImage(app)).toBe('');
    } finally {
      await app.close();
    }
  } finally {
    cleanup(dir);
  }
});

// ── plan 220: the catalog commit ends rollback ───────────────────────────────

test('apply failure after the catalog commit keeps the canonical asset in place (plan 220)', async () => {
  const dir = createTempDir();
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      const stagedDir = resolve(dir, 'data', '.media-staging');
      mkdirSync(stagedDir, { recursive: true });
      const staged = resolve(stagedDir, 'staged-output-480.webp');
      writeFileSync(staged, 'STAGED-BYTES');
      craftIntent(dir, 'intent-post-commit', [staged]);

      // Fault injection (same prototype-spy pattern as syncInterval.test.ts):
      // the intent save that follows the successful catalog write fails —
      // e.g. ENOSPC in production.
      vi.spyOn(MediaIntentRepository.prototype, 'save').mockImplementationOnce(() => {
        throw new Error('injected intents.save failure');
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/media/intents/intent-post-commit/apply',
        headers: headers(app),
      });
      expect(res.statusCode).toBe(500);
      expect(res.json().error.code).toBe('APPLY_FAILED');

      // The JSON already points at the canonical path, so the file must stay
      // there: rolling it back to staging would split JSON and assets.
      const canonical = resolve(dir, 'assets', 'images', 'p1-480.webp');
      expect(existsSync(canonical)).toBe(true);
      expect(readFileSync(canonical, 'utf8')).toBe('STAGED-BYTES');
      expect(existsSync(staged)).toBe(false);

      // The catalog write really committed before the failure.
      expect(await productImage(app)).toBe('assets/images/p1-480.webp');
    } finally {
      await app.close();
    }
  } finally {
    cleanup(dir);
  }
});

test('apply failure before the catalog commit still rolls the promoted file back (plan 220)', async () => {
  const dir = createTempDir();
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      const stagedDir = resolve(dir, 'data', '.media-staging');
      mkdirSync(stagedDir, { recursive: true });
      const staged = resolve(stagedDir, 'staged-rollback-480.webp');
      writeFileSync(staged, 'STAGED-BYTES');
      craftIntent(dir, 'intent-pre-commit', [staged]);
      const revBefore = await revision(app);

      // Fault injection: the catalog write itself fails (revision conflict /
      // IO error). The file was promoted but the JSON never committed, so the
      // rollback must still return it to staging.
      vi.spyOn(ProductRepository.prototype, 'writeCatalog').mockResolvedValueOnce({
        ok: false,
        error: 'injected catalog write failure',
        statusCode: 409,
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/media/intents/intent-pre-commit/apply',
        headers: headers(app),
      });
      expect(res.statusCode).toBe(500);
      expect(res.json().error.code).toBe('APPLY_FAILED');

      // Rolled back: staged file restored, canonical target absent, catalog
      // untouched.
      expect(existsSync(resolve(dir, 'assets', 'images', 'p1-480.webp'))).toBe(false);
      expect(existsSync(staged)).toBe(true);
      expect(readFileSync(staged, 'utf8')).toBe('STAGED-BYTES');
      expect(await revision(app)).toBe(revBefore);
      expect(await productImage(app)).toBe('');
    } finally {
      await app.close();
    }
  } finally {
    cleanup(dir);
  }
});

// ── plan 315: destinos canónicos según el formato de origen ─────────────────

test.each([
  ['variant', 'assets/images/foto.jpg', 'assets/images/foto-480.webp'],
  ['variant', 'assets/images/foto.jpeg', 'assets/images/foto-480.webp'],
  ['variant', 'assets/images/foto.png', 'assets/images/foto-480.webp'],
  ['avif', 'assets/images/foto.jpg', 'assets/images/foto.avif'],
  ['avif', 'assets/images/foto.jpeg', 'assets/images/foto.avif'],
  ['avif', 'assets/images/foto.png', 'assets/images/foto.avif'],
])('apply %s of %s promotes to %s (plan 315)', async (type, target, expected) => {
  const dir = createTempDir();
  setup(dir);
  try {
    const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
    await app.ready();
    try {
      const stagedDir = resolve(dir, 'data', '.media-staging');
      mkdirSync(stagedDir, { recursive: true });
      const staged = resolve(stagedDir, `out-${type}`);
      writeFileSync(staged, 'BYTES');
      craftIntent(dir, 'intent-315', [staged], type, target);

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/media/intents/intent-315/apply',
        headers: headers(app),
      });
      expect(res.statusCode).toBe(200);
      expect(existsSync(resolve(dir, expected))).toBe(true);
    } finally {
      await app.close();
    }
  } finally {
    cleanup(dir);
  }
});
