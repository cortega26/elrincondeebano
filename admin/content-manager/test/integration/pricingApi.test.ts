import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../../src/server/app.ts';
import { PRICING_RELATIVE_PATH } from '../../src/server/repositories/pricingRepository.ts';

// Plan 296 Fase 2: API del dominio privado de precios contra un repo temporal.

function makeRepo(): string {
  const dir = resolve(tmpdir(), `cm-pricing-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(resolve(dir, 'data'), { recursive: true });
  mkdirSync(resolve(dir, 'astro-poc', 'src', 'data'), { recursive: true });
  writeFileSync(
    resolve(dir, 'data', 'product_data.json'),
    JSON.stringify({
      version: 'test',
      last_updated: '2026-12-27T00:00:00.000Z',
      rev: 1,
      schema_version: 1,
      products: [
        {
          id: 'p1',
          sku: 'SKU-1',
          name: 'Toalla Nova',
          description: '',
          price: 2000,
          discount: 100,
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
          name: 'Producto Archivado',
          description: '',
          price: 1000,
          discount: 0,
          stock: true,
          category: 'aseo',
          image_path: '',
          image_avif_path: '',
          order: 1,
          is_archived: true,
          rev: 1,
          field_last_modified: {},
        },
      ],
    })
  );
  writeFileSync(
    resolve(dir, 'data', 'category_registry.json'),
    JSON.stringify({ nav_groups: [], categories: [] })
  );
  writeFileSync(
    resolve(dir, 'astro-poc', 'src', 'data', 'storefront-experience.json'),
    JSON.stringify({ trustBar: {}, home: {}, bundles: [] })
  );
  return dir;
}

describe('pricing API (plan 296 Fase 2)', () => {
  let dir: string;
  let app: FastifyInstance;

  beforeEach(async () => {
    dir = makeRepo();
    app = createApp({ repoRoot: dir, enableWrites: true });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('GET /pricing devuelve seed con no-store y sin crear archivo', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/pricing' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.json()).toMatchObject({
      schema_version: 1,
      rev: 0,
      settings: { min_markup_percent: 20, fixed_fee_clp: 500, stale_after_days: 7 },
      products: [],
      offers: [],
      outbox: [],
    });
    expect(existsSync(resolve(dir, PRICING_RELATIVE_PATH))).toBe(false);
  });

  it('mapea por SKU (canonicaliza a id), registra costo, audita, cubre y detalla', async () => {
    const mapped = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      payload: {
        expected_rev: 0,
        product_id: 'SKU-1',
        competitor_source: 'manual',
        competitor_name: 'Líder',
        competitor_regular_price: 1500,
        competitor_promo_price: 1200,
        promo_ends_at: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
      },
    });
    expect(mapped.statusCode).toBe(200);
    expect(mapped.json()).toMatchObject({
      rev: 1,
      product: {
        product_id: 'p1',
        competitor_source: 'manual',
        competitor_regular_price: 1500,
        competitor_promo_price: 1200,
      },
    });
    expect(mapped.headers['cache-control']).toBe('no-store');

    const recorded = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/record',
      payload: {
        expected_rev: 1,
        product_id: 'p1',
        cost_source: 'manual',
        manual_cost: 900,
        landed_cost: 1000,
        pack_quantity: 2,
        unit: 'pack',
        tax_included: true,
      },
    });
    expect(recorded.statusCode).toBe(200);
    expect(recorded.json()).toMatchObject({
      rev: 2,
      product: {
        product_id: 'p1',
        manual_cost: 900,
        landed_cost: 1000,
        pack_quantity: 2,
        unit: 'pack',
      },
    });

    const audit = await app.inject({ method: 'GET', url: '/api/v1/pricing/audit' });
    expect(audit.statusCode).toBe(200);
    const body = audit.json();
    expect(body.summary).toMatchObject({
      total: 1,
      with_cost: 1,
      mapped: 1,
      comparable: 1,
      fresh: 1,
      stale: 0,
    });
    expect(body.items[0]).toMatchObject({
      product_id: 'p1',
      effective_price: 1900,
      cost: 1000,
      floor: 1700,
      regular_floor: 2300,
      margin: 900,
      max_discount: 200,
      competitor_savings: 300,
      offer_100: 1600,
      offer_aggressive: 1700,
      offer_sustainable: 2300,
      risk_end_of_promo: true,
      state: 'riesgo_fin_promo',
    });
    expect(body.items[0].warnings).toEqual(['precio_bajo_piso_regular', 'sin_oferta_sostenible']);

    const archived = await app.inject({
      method: 'GET',
      url: '/api/v1/pricing/audit?include_archived=true',
    });
    expect(archived.json().summary.total).toBe(2);
    expect(archived.json().summary.by_state.sin_mapeo).toBe(1);

    const filtered = await app.inject({ method: 'GET', url: '/api/v1/pricing/audit?state=ok' });
    expect(filtered.json().total_filtered).toBe(0);
    const badState = await app.inject({ method: 'GET', url: '/api/v1/pricing/audit?state=nope' });
    expect(badState.statusCode).toBe(400);

    const coverage = await app.inject({ method: 'GET', url: '/api/v1/pricing/coverage' });
    expect(coverage.json()).toMatchObject({
      active_products: 1,
      total_catalog: 2,
      summary: { total: 1, with_cost: 1, mapped: 1, average_margin: 900 },
      by_category: [
        {
          category: 'aseo',
          summary: { total: 1, with_cost: 1, mapped: 1, average_margin: 900 },
        },
      ],
    });

    const detail = await app.inject({ method: 'GET', url: '/api/v1/pricing/products/SKU-1' });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({
      rev: 2,
      product: { id: 'p1', sku: 'SKU-1', name: 'Toalla Nova' },
      pricing: { product_id: 'p1', manual_cost: 900 },
      evaluation: { state: 'riesgo_fin_promo', margin: 900 },
      offers: [],
    });
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/pricing/products/missing' })).statusCode
    ).toBe(404);
  });

  it('settings: GET/PUT con rev optimista y validación', async () => {
    const initial = await app.inject({ method: 'GET', url: '/api/v1/pricing/settings' });
    expect(initial.json()).toEqual({
      rev: 0,
      settings: { min_markup_percent: 20, fixed_fee_clp: 500, stale_after_days: 7 },
    });

    const missingRev = await app.inject({
      method: 'PUT',
      url: '/api/v1/pricing/settings',
      payload: {},
    });
    expect(missingRev.statusCode).toBe(400);
    const invalid = await app.inject({
      method: 'PUT',
      url: '/api/v1/pricing/settings',
      payload: { expected_rev: 0, min_markup_percent: -1 },
    });
    expect(invalid.statusCode).toBe(422);

    const updated = await app.inject({
      method: 'PUT',
      url: '/api/v1/pricing/settings',
      payload: { expected_rev: 0, min_markup_percent: 25, stale_after_days: 14 },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      rev: 1,
      settings: { min_markup_percent: 25, fixed_fee_clp: 500, stale_after_days: 14 },
    });

    const stale = await app.inject({
      method: 'PUT',
      url: '/api/v1/pricing/settings',
      payload: { expected_rev: 0, min_markup_percent: 30 },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error).toMatchObject({ code: 'REV_CONFLICT', details: { current_rev: 1 } });
  });

  it('import/export CSV: round-trip, canonicalización, errores y replace', async () => {
    const csv =
      'product_id,manual_cost,landed_cost,cost_source,competitor_source,competitor_regular_price,pack_quantity,unit\n' +
      'SKU-1,800,900,manual,manual,1500,3,caja\n';
    const imported = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/import',
      payload: { expected_rev: 0, csv },
    });
    expect(imported.statusCode).toBe(200);
    expect(imported.json()).toEqual({ rev: 1, imported: 1 });

    const doc = (await app.inject({ method: 'GET', url: '/api/v1/pricing' })).json();
    expect(doc.products[0]).toMatchObject({
      product_id: 'p1',
      manual_cost: 800,
      landed_cost: 900,
      competitor_source: 'manual',
      competitor_regular_price: 1500,
      pack_quantity: 3,
      unit: 'caja',
    });
    expect(doc.products[0].competitor_updated_at).toBeTruthy();

    const exported = await app.inject({ method: 'GET', url: '/api/v1/pricing/export.csv' });
    expect(exported.statusCode).toBe(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.headers['content-disposition']).toContain('pricing-export.csv');
    expect(exported.body.trim().split('\n')).toHaveLength(2);
    expect(exported.body).toContain('p1,manual,800,900,true,3,caja');

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/import',
      payload: { expected_rev: 1, csv: 'product_id,manual_cost\nnope,100\n' },
    });
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json().error.code).toBe('UNKNOWN_PRODUCTS');

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/import',
      payload: {
        expected_rev: 1,
        csv: 'product_id,manual_cost\nSKU-1,100\np1,200\n',
      },
    });
    expect(duplicate.statusCode).toBe(422);

    const emptyCsv = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/import',
      payload: { expected_rev: 1, csv: '  ' },
    });
    expect(emptyCsv.statusCode).toBe(400);

    const replaced = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/import',
      payload: { expected_rev: 1, csv: 'product_id,manual_cost\np2,150\n', replace: true },
    });
    expect(replaced.json()).toEqual({ rev: 2, imported: 1 });
    const after = (await app.inject({ method: 'GET', url: '/api/v1/pricing' })).json();
    expect(after.products).toHaveLength(1);
    expect(after.products[0]).toMatchObject({ product_id: 'p2', manual_cost: 150 });
  });

  it('unmap conserva el costo manual y elimina la competencia', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      payload: {
        expected_rev: 0,
        product_id: 'p1',
        competitor_source: 'manual',
        competitor_regular_price: 1500,
        manual_cost: 800,
      },
    });
    const unmapped = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/unmap',
      payload: { expected_rev: 1, product_id: 'SKU-1' },
    });
    expect(unmapped.statusCode).toBe(200);
    expect(unmapped.json()).toMatchObject({
      rev: 2,
      product: {
        product_id: 'p1',
        competitor_source: 'none',
        competitor_regular_price: null,
        manual_cost: 800,
      },
    });
    const missing = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/unmap',
      payload: { expected_rev: 2, product_id: 'missing' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('ofertas: aplica descuento al catálogo, registra outbox, revierte y reconcilia', async () => {
    const apply = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers',
      payload: {
        expected_rev: 0,
        product_id: 'p1',
        discount: 500,
        expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      },
    });
    expect(apply.statusCode).toBe(200);
    const offer = apply.json().offer;
    expect(offer).toMatchObject({
      status: 'applied',
      product_id: 'p1',
      discount: 500,
      previous_discount: 100,
    });
    expect(apply.json().rev).toBe(2);

    const catalog = JSON.parse(readFileSync(resolve(dir, 'data/product_data.json'), 'utf8'));
    expect(catalog.products[0].discount).toBe(500);
    expect(catalog.products[0].field_last_modified.discount.by).toBe('pricing');

    const offers = await app.inject({ method: 'GET', url: '/api/v1/pricing/offers' });
    expect(offers.json()).toMatchObject({
      rev: 2,
      offers: [{ offer_id: offer.offer_id, status: 'applied' }],
      outbox: [{ action: 'apply_offer', status: 'done' }],
    });

    const pastExpiry = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers',
      payload: {
        expected_rev: 2,
        product_id: 'p1',
        discount: 200,
        expires_at: '2020-01-01T00:00:00.000Z',
      },
    });
    expect(pastExpiry.statusCode).toBe(422);

    const reconciled = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers/reconcile',
      payload: { expected_rev: 2 },
    });
    expect(reconciled.statusCode).toBe(200);
    expect(reconciled.json().offers[0].status).toBe('applied');

    const reverted = await app.inject({
      method: 'POST',
      url: `/api/v1/pricing/offers/${offer.offer_id}/revert`,
      payload: { expected_rev: 3 },
    });
    expect(reverted.statusCode).toBe(200);
    expect(reverted.json().offer).toMatchObject({ status: 'reverted', discount: 500 });
    const revAfterRevert = reverted.json().rev as number;
    const catalogAfter = JSON.parse(readFileSync(resolve(dir, 'data/product_data.json'), 'utf8'));
    expect(catalogAfter.products[0].discount).toBe(100);

    const doubleRevert = await app.inject({
      method: 'POST',
      url: `/api/v1/pricing/offers/${offer.offer_id}/revert`,
      payload: { expected_rev: revAfterRevert },
    });
    expect(doubleRevert.statusCode).toBe(409);
    expect(doubleRevert.json().error.code).toBe('OFFER_STATE');
    const missingOffer = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers/nope/revert',
      payload: { expected_rev: revAfterRevert },
    });
    expect(missingOffer.statusCode).toBe(404);
  });

  it('valida cuerpos 400/404/422 sin tocar el catálogo', async () => {
    const badRev = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      payload: { expected_rev: 'cero', product_id: 'p1' },
    });
    expect(badRev.statusCode).toBe(400);
    const missingProduct = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      payload: { expected_rev: 0, product_id: 'nope', competitor_name: 'Líder' },
    });
    expect(missingProduct.statusCode).toBe(404);
    const invalidFields = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      payload: { expected_rev: 0, product_id: 'p1', manual_cost: -5 },
    });
    expect(invalidFields.statusCode).toBe(422);
    const badDiscount = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers',
      payload: { expected_rev: 0, product_id: 'p1', discount: 'mucho' },
    });
    expect(badDiscount.statusCode).toBe(400);
    const badExpires = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/offers',
      payload: { expected_rev: 0, product_id: 'p1', discount: 100, expires_at: 5 },
    });
    expect(badExpires.statusCode).toBe(400);
    expect(
      (await app.inject({ method: 'POST', url: '/api/v1/pricing/offers/reconcile', payload: {} }))
        .statusCode
    ).toBe(400);
  });

  it('un documento corrupto responde 500 sanitizado y no se sobrescribe', async () => {
    const file = resolve(dir, PRICING_RELATIVE_PATH);
    mkdirSync(resolve(dir, 'data', '.pricing'), { recursive: true });
    writeFileSync(file, '{corrupto');
    const read = await app.inject({ method: 'GET', url: '/api/v1/pricing' });
    expect(read.statusCode).toBe(500);
    expect(read.json()).toEqual({
      error: { code: 'PRICING_UNREADABLE', message: 'No se pudo leer el documento de precios' },
    });
    expect(read.body).not.toContain(dir);
    expect(read.body).not.toContain('Invalid JSON');
    const audit = await app.inject({ method: 'GET', url: '/api/v1/pricing/audit' });
    expect(audit.statusCode).toBe(500);
    const write = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      payload: { expected_rev: 0, product_id: 'p1', manual_cost: 100 },
    });
    expect(write.statusCode).toBe(500);
    expect(readFileSync(file, 'utf8')).toBe('{corrupto');
  });

  it('modo read-only rechaza mutaciones y permite lecturas', async () => {
    const ro = createApp({ repoRoot: dir, enableWrites: false, logger: false });
    await ro.ready();
    try {
      const read = await ro.inject({ method: 'GET', url: '/api/v1/pricing' });
      expect(read.statusCode).toBe(200);
      const write = await ro.inject({
        method: 'POST',
        url: '/api/v1/pricing/map',
        payload: { expected_rev: 0, product_id: 'p1', manual_cost: 100 },
      });
      expect(write.statusCode).toBe(405);
    } finally {
      await ro.close();
    }
  });

  it('bloquea lectura y escritura desde un Host no loopback', async () => {
    const read = await app.inject({
      method: 'GET',
      url: '/api/v1/pricing',
      headers: { host: '192.168.1.10:3000' },
    });
    expect([401, 403]).toContain(read.statusCode);
    const write = await app.inject({
      method: 'POST',
      url: '/api/v1/pricing/map',
      headers: { host: '192.168.1.10:3000' },
      payload: { expected_rev: 0, product_id: 'p1', manual_cost: 100 },
    });
    expect([401, 403]).toContain(write.statusCode);
  });
});
