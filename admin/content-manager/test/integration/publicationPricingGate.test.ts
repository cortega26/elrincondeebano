import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../../src/server/app.ts';
import { CREDENTIAL_HEADER } from '../../src/server/security/launchCredential.ts';
import { PRICING_RELATIVE_PATH } from '../../src/server/repositories/pricingRepository.ts';
import {
  DEFAULT_PRICING_SETTINGS,
  type PricingDocument,
  type PricingOffer,
} from '../../src/shared/schemas/pricing.ts';

// Plan 296 Fase 3a: bloqueo de publish por ofertas vencidas sin revertir.

const NOW_ISO = '2026-12-27T12:00:00.000Z';
const tempDirs: string[] = [];
const apps: FastifyInstance[] = [];

function credHeaders(app: FastifyInstance): Record<string, string> {
  const cred = (app as unknown as { launchCredential?: string }).launchCredential ?? '';
  return { [CREDENTIAL_HEADER]: cred };
}

function product(id: string, name: string, price: number, discount = 0) {
  return {
    id,
    name,
    description: '',
    price,
    discount,
    stock: true,
    category: 'aseo',
    image_path: '',
    image_avif_path: '',
    order: 0,
    is_archived: false,
    rev: 1,
    field_last_modified: {},
  };
}

function makeRepo(): string {
  const dir = mkdtempSync(resolve(tmpdir(), 'cm-pricing-gate-'));
  tempDirs.push(dir);
  const dataDir = resolve(dir, 'data');
  const astroData = resolve(dir, 'astro-poc', 'src', 'data');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(astroData, { recursive: true });
  mkdirSync(resolve(dir, 'assets', 'images'), { recursive: true });
  writeFileSync(
    resolve(dataDir, 'product_data.json'),
    JSON.stringify({
      version: 't',
      last_updated: NOW_ISO,
      rev: 1,
      schema_version: 1,
      products: [product('p1', 'Toalla Nova', 1000, 100)],
    })
  );
  writeFileSync(
    resolve(dataDir, 'category_registry.json'),
    JSON.stringify({ nav_groups: [], categories: [] })
  );
  writeFileSync(
    resolve(astroData, 'storefront-experience.json'),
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
  writeFileSync(resolve(astroData, 'storefront-bundles.json'), JSON.stringify({ bundles: [] }));
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, encoding: 'utf-8' });
  execFileSync('git', ['config', 'user.email', 'test@test.com'], { cwd: dir, encoding: 'utf-8' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, encoding: 'utf-8' });
  execFileSync('git', ['add', '-A'], { cwd: dir, encoding: 'utf-8' });
  execFileSync('git', ['commit', '-m', 'initial'], { cwd: dir, encoding: 'utf-8' });
  return dir;
}

function seedPricing(dir: string, offers: PricingOffer[]): void {
  const doc: PricingDocument = {
    schema_version: 1,
    rev: 1,
    updated_at: NOW_ISO,
    settings: { ...DEFAULT_PRICING_SETTINGS },
    products: [],
    offers,
    outbox: [],
  };
  mkdirSync(resolve(dir, 'data', '.pricing'), { recursive: true });
  writeFileSync(resolve(dir, PRICING_RELATIVE_PATH), JSON.stringify(doc));
}

function offer(overrides: Partial<PricingOffer> = {}): PricingOffer {
  return {
    offer_id: 'offer-exp',
    product_id: 'p1',
    status: 'applied',
    discount: 100,
    previous_discount: 0,
    catalog_rev_at_apply: 1,
    created_at: NOW_ISO,
    updated_at: NOW_ISO,
    applied_at: NOW_ISO,
    expires_at: '2026-12-26T00:00:00.000Z',
    reverted_at: null,
    error: null,
    ...overrides,
  };
}

async function makeApp(dir: string): Promise<FastifyInstance> {
  const app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
  apps.push(app);
  await app.ready();
  return app;
}

async function pollJob(
  app: FastifyInstance,
  jobId: string
): Promise<{ status: string; error?: string }> {
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    const res = await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}` });
    const body = res.json<{ status: string; error?: string }>();
    if (['completed', 'failed', 'cancelled'].includes(body.status)) return body;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 50));
  }
  throw new Error(`job ${jobId} did not finish in time`);
}

afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('publication pricing gate (plan 296 Fase 3a)', () => {
  it('sin pricing.json permite preview y publicación (no-op)', async () => {
    const dir = makeRepo();
    const app = await makeApp(dir);
    const preview = await app.inject({ method: 'POST', url: '/api/v1/publications/preview' });
    expect(preview.statusCode).toBe(200);
    const body = preview.json<{
      preflight: { ok: boolean; checks: Array<{ name: string; status: string }> };
    }>();
    expect(body.preflight.ok).toBe(true);
    expect(body.preflight.checks.find((check) => check.name === 'pricing-offers')?.status).toBe(
      'pass'
    );
    const publish = await app.inject({
      method: 'POST',
      url: '/api/v1/publications',
      headers: credHeaders(app),
      payload: { commitMessage: 'test', push: false },
    });
    expect(publish.statusCode).toBe(200);
  });

  it('bloquea preview y POST /publications si hay oferta aplicada vencida por reloj', async () => {
    const dir = makeRepo();
    seedPricing(dir, [offer()]);
    const app = await makeApp(dir);

    const preview = await app.inject({ method: 'POST', url: '/api/v1/publications/preview' });
    const previewBody = preview.json<{
      preflight: {
        ok: boolean;
        errors: string[];
        checks: Array<{ name: string; status: string; message: string }>;
      };
    }>();
    expect(previewBody.preflight.ok).toBe(false);
    expect(previewBody.preflight.errors.join(' ')).toContain('offer-exp');
    expect(previewBody.preflight.errors.join(' ')).toContain('/pricing');
    const check = previewBody.preflight.checks.find((entry) => entry.name === 'pricing-offers');
    expect(check).toMatchObject({ status: 'fail' });
    expect(check?.message).toContain('offer-exp');
    expect(previewBody.preflight.errors.join(' ')).not.toMatch(/manual_cost|margen|costo/i);

    const publish = await app.inject({
      method: 'POST',
      url: '/api/v1/publications',
      headers: credHeaders(app),
      payload: { commitMessage: 'test', push: false },
    });
    expect(publish.statusCode).toBe(409);
    expect(publish.json()).toMatchObject({
      error: {
        code: 'PRICING_OFFERS_EXPIRED',
        details: { offers: [{ offer_id: 'offer-exp', product_id: 'p1' }] },
      },
    });
    expect(publish.json().error.message).toContain('offer-exp');
  });

  it('allowlist de estado expired y vuelve a permitir tras revertir la oferta', async () => {
    const dir = makeRepo();
    seedPricing(dir, [offer({ status: 'expired' })]);
    const app = await makeApp(dir);

    const blocked = await app.inject({ method: 'POST', url: '/api/v1/publications/preview' });
    expect(blocked.json().preflight.ok).toBe(false);

    const revert = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers/offer-exp/revert',
      headers: credHeaders(app),
      payload: { expected_rev: 1 },
    });
    expect(revert.statusCode).toBe(200);
    expect(revert.json().offer.status).toBe('reverted');

    const preview = await app.inject({ method: 'POST', url: '/api/v1/publications/preview' });
    const body = preview.json<{ preflight: { ok: boolean; errors: string[] } }>();
    expect(body.preflight.ok).toBe(true);
    expect(body.preflight.errors).toEqual([]);
    const publish = await app.inject({
      method: 'POST',
      url: '/api/v1/publications',
      headers: credHeaders(app),
      payload: { commitMessage: 'test', push: false },
    });
    expect(publish.statusCode).toBe(200);
  });

  it('pricing.json corrupto falla cerrado con PRICING_UNREADABLE', async () => {
    const dir = makeRepo();
    mkdirSync(resolve(dir, 'data', '.pricing'), { recursive: true });
    writeFileSync(resolve(dir, PRICING_RELATIVE_PATH), '{corrupto');
    const app = await makeApp(dir);

    const preview = await app.inject({ method: 'POST', url: '/api/v1/publications/preview' });
    const body = preview.json<{
      preflight: { ok: boolean; checks: Array<{ name: string; status: string }> };
    }>();
    expect(body.preflight.ok).toBe(false);
    expect(body.preflight.checks.find((entry) => entry.name === 'pricing-offers')?.status).toBe(
      'fail'
    );

    const publish = await app.inject({
      method: 'POST',
      url: '/api/v1/publications',
      headers: credHeaders(app),
      payload: { commitMessage: 'test', push: false },
    });
    expect(publish.statusCode).toBe(500);
    expect(publish.json().error.code).toBe('PRICING_UNREADABLE');
    expect(publish.body).not.toContain(dir);
  });

  it('una publicación programada re-chequea el gate al dispararse y falla sin commit', async () => {
    const dir = makeRepo();
    const productPath = resolve(dir, 'data', 'product_data.json');
    const catalog = JSON.parse(
      execFileSync('git', ['show', 'HEAD:data/product_data.json'], {
        cwd: dir,
        encoding: 'utf-8',
      })
    );
    catalog.products[0].price = 1100;
    writeFileSync(productPath, JSON.stringify(catalog));

    const start = Date.now();
    seedPricing(dir, [
      offer({
        expires_at: new Date(start + 700).toISOString(),
        status: 'applied',
      }),
    ]);
    const app = await makeApp(dir);
    const publish = await app.inject({
      method: 'POST',
      url: '/api/v1/publications',
      headers: credHeaders(app),
      payload: {
        commitMessage: 'scheduled test',
        push: false,
        publishAt: new Date(start + 1300).toISOString(),
      },
    });
    expect(publish.statusCode).toBe(200);
    const { job_id } = publish.json<{ job_id: string }>();

    const job = await pollJob(app, job_id);
    expect(job.status).toBe('failed');
    expect(job.error).toContain('oferta(s) de precio vencida(s)');
    expect(job.error).toContain('offer-exp');

    const log = execFileSync('git', ['log', '--oneline'], { cwd: dir, encoding: 'utf-8' })
      .trim()
      .split('\n');
    expect(log).toHaveLength(1);
  });
});
