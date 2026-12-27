import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createApp } from '../../content-manager/src/server/app.ts';
import { PRICING_RELATIVE_PATH } from '../../content-manager/src/server/repositories/pricingRepository.ts';
import { AdminClient } from '../src/adminClient.js';
import { FakeGh } from './fakes.js';
import { callJson, startHarness, type Harness } from './harness.js';

// Plan 296 Fase 2: integración real MCP → AdminClient → Fastify → data/.pricing/.

let dir: string;
let app: ReturnType<typeof createApp>;
let harness: Harness | undefined;

function seedRepo(repoDir: string): void {
  mkdirSync(resolve(repoDir, 'data'), { recursive: true });
  mkdirSync(resolve(repoDir, 'astro-poc', 'src', 'data'), { recursive: true });
  writeFileSync(
    resolve(repoDir, 'data', 'product_data.json'),
    JSON.stringify({
      version: 'pricing-it',
      last_updated: '2026-12-27T00:00:00.000Z',
      rev: 1,
      schema_version: 1,
      products: [
        {
          id: 'p1',
          sku: 'SKU-1',
          name: 'Toalla Nova',
          description: '',
          price: 1000,
          discount: 0,
          stock: true,
          category: 'aseo',
          image_path: '',
          image_avif_path: '',
          order: 0,
          is_archived: false,
          rev: 1,
          field_last_modified: {},
        },
        {
          id: 'p2',
          sku: 'SKU-2',
          name: 'Detergente',
          description: '',
          price: 500,
          discount: 0,
          stock: true,
          category: 'aseo',
          image_path: '',
          image_avif_path: '',
          order: 1,
          is_archived: false,
          rev: 1,
          field_last_modified: {},
        },
      ],
    })
  );
  writeFileSync(
    resolve(repoDir, 'data', 'category_registry.json'),
    JSON.stringify({ nav_groups: [], categories: [] })
  );
  writeFileSync(
    resolve(repoDir, 'astro-poc', 'src', 'data', 'storefront-experience.json'),
    JSON.stringify({ trustBar: {}, home: {}, bundles: [] })
  );
}

beforeAll(async () => {
  dir = resolve(tmpdir(), `mcp-pricing-it-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  seedRepo(dir);
  app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
  await app.ready();
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  const baseUrl = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : '';
  const admin = new AdminClient({ adminUrl: baseUrl, timeoutMs: 5_000 });
  harness = await startHarness({
    admin,
    gh: new FakeGh(),
    config: { allowWrites: true, jobWaitMs: 0, adminUrl: baseUrl },
  });
});

afterAll(async () => {
  await harness?.close();
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('integración MCP + admin: dominio de precios (plan 296 Fase 2)', () => {
  it('registra costos, mapea, audita bajo costo/piso/margen y persiste en data/.pricing/', async () => {
    if (!harness) throw new Error('harness not ready');

    const recorded = await callJson(harness.client, 'pricing_record', {
      product_id: 'p2',
      cost_source: 'manual',
      manual_cost: 700,
    });
    expect(recorded.isError).toBe(false);
    expect(recorded.json.product).toMatchObject({
      product_id: 'p2',
      manual_cost: 700,
      competitor_source: 'none',
    });

    const mapped = await callJson(harness.client, 'pricing_map', {
      product_id: 'SKU-1',
      cost_source: 'manual',
      manual_cost: 900,
      competitor_source: 'manual',
      competitor_name: 'Líder',
      competitor_regular_price: 900,
      competitor_promo_price: null,
    });
    expect(mapped.isError).toBe(false);
    expect(mapped.json).toMatchObject({
      rev: 2,
      product: {
        product_id: 'p1',
        competitor_source: 'manual',
        competitor_regular_price: 900,
        competitor_updated_at: expect.any(String),
      },
      retried: false,
    });

    const audit = await callJson(harness.client, 'pricing_audit', { limit: 10 });
    expect(audit.isError).toBe(false);
    const items = audit.json.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      product_id: 'p1',
      state: 'bajo_piso',
      cost: 900,
      floor: 1580,
      margin: 100,
      mapped: true,
      comparable: true,
    });
    expect(items[1]).toMatchObject({
      product_id: 'p2',
      state: 'bajo_costo',
      cost: 700,
      floor: 1340,
      margin: -200,
    });
    expect(audit.json.stats).toMatchObject({
      total: 2,
      with_cost: 2,
      mapped: 1,
      by_state: { bajo_piso: 1, bajo_costo: 1, sin_mapeo: 0 },
      average_margin: -50,
    });
    expect(audit.json.summary).toContain('bajo piso');

    const coverage = await callJson(harness.client, 'pricing_coverage');
    expect(coverage.json.stats).toMatchObject({ with_cost: 2, mapped: 1 });
    expect(coverage.json.active_products).toBe(2);

    const detail = await callJson(harness.client, 'pricing_product', { product_id: 'p1' });
    expect(detail.json.evaluation).toMatchObject({
      state: 'bajo_piso',
      floor: 1580,
      margin: 100,
    });

    const settings = await callJson(harness.client, 'pricing_settings', {
      min_markup_percent: 25,
    });
    expect(settings.isError).toBe(false);
    expect(settings.json).toMatchObject({
      rev: 3,
      settings: { min_markup_percent: 25, fixed_fee_clp: 500, stale_after_days: 7 },
    });

    const file = resolve(dir, PRICING_RELATIVE_PATH);
    const persisted = JSON.parse(readFileSync(file, 'utf8'));
    expect(persisted).toMatchObject({
      rev: 3,
      settings: { min_markup_percent: 25 },
    });
    expect(persisted.products).toHaveLength(2);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);

    const catalogRaw = readFileSync(resolve(dir, 'data', 'product_data.json'), 'utf8');
    expect(catalogRaw).not.toContain('manual_cost');
    expect(catalogRaw).not.toContain('competitor_regular_price');

    const unmapped = await callJson(harness.client, 'pricing_unmap', { product_id: 'p1' });
    expect(unmapped.isError).toBe(false);
    expect(unmapped.json.product).toMatchObject({
      product_id: 'p1',
      competitor_source: 'none',
      manual_cost: 900,
    });

    const noConfirm = await callJson(harness.client, 'pricing_apply_offer', {
      product_id: 'p1',
      discount: 300,
    });
    expect(noConfirm.isError).toBe(true);
    expect(noConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    const applied = await callJson(harness.client, 'pricing_apply_offer', {
      product_id: 'p1',
      discount: 300,
      expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      confirm: true,
    });
    expect(applied.isError).toBe(false);
    const offerId = (applied.json.offer as { offer_id: string }).offer_id;
    expect(applied.json.offer).toMatchObject({
      product_id: 'p1',
      status: 'applied',
      discount: 300,
      previous_discount: 0,
    });
    const catalogAfterOffer = JSON.parse(
      readFileSync(resolve(dir, 'data', 'product_data.json'), 'utf8')
    );
    expect(catalogAfterOffer.products[0].discount).toBe(300);

    const promos = await callJson(harness.client, 'pricing_promos', { product_id: 'p1' });
    expect(promos.isError).toBe(false);
    expect(
      (promos.json.offers as Array<Record<string, unknown>>).some(
        (offer) => offer.offer_id === offerId && offer.status === 'applied'
      )
    ).toBe(true);

    const reverted = await callJson(harness.client, 'pricing_revert_offer', {
      offer_id: offerId,
      confirm: true,
    });
    expect(reverted.isError).toBe(false);
    expect(reverted.json.offer).toMatchObject({ offer_id: offerId, status: 'reverted' });
    const catalogAfterRevert = JSON.parse(
      readFileSync(resolve(dir, 'data', 'product_data.json'), 'utf8')
    );
    expect(catalogAfterRevert.products[0].discount).toBe(0);
  });
});
