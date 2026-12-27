import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '../src/errors.js';
import { makeProduct } from './fakes.js';
import { callJson, makeRig, startHarness, type Harness } from './harness.js';

let harness: Harness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

function pricingEntry(overrides: Record<string, unknown> = {}) {
  return {
    product_id: 'p1',
    cost_source: 'manual' as const,
    manual_cost: null as number | null,
    landed_cost: null as number | null,
    tax_included: true,
    pack_quantity: 1,
    unit: 'unidad',
    competitor_source: 'none' as const,
    competitor_name: null,
    competitor_ean: null,
    competitor_sku: null,
    competitor_url: null,
    competitor_regular_price: null as number | null,
    competitor_promo_price: null as number | null,
    promo_type: 'none' as const,
    promo_limit_qty: null,
    promo_ends_at: null,
    competitor_updated_at: null,
    notes: null,
    ...overrides,
  };
}

function rigWithPricing(options: { allowWrites?: boolean } = {}) {
  const rig = makeRig({
    allowWrites: options.allowWrites ?? false,
    products: [
      makeProduct({ id: 'p1', sku: 'SKU-1', name: 'Toalla Nova', price: 1000, discount: 0 }),
      makeProduct({ id: 'p2', sku: 'SKU-2', name: 'Detergente', price: 500, discount: 0 }),
    ],
  });
  rig.admin.pricingProducts = [
    pricingEntry({
      product_id: 'p1',
      manual_cost: 900,
      competitor_source: 'manual',
      competitor_regular_price: 800,
      competitor_updated_at: '2026-12-27T00:00:00.000Z',
    }),
    pricingEntry({ product_id: 'p2', manual_cost: 700 }),
  ];
  return rig;
}

describe('tools MCP de precios (plan 296 Fase 2)', () => {
  it('pricing_audit y pricing_coverage muestran bajo costo, bajo piso, cobertura y margen', async () => {
    const rig = rigWithPricing();
    harness = await startHarness(rig.ctx);

    const audit = await callJson(harness.client, 'pricing_audit', {
      limit: 10,
      include_archived: false,
    });
    expect(audit.isError).toBe(false);
    const items = audit.json.items as Array<Record<string, unknown>>;
    expect(items[0]).toMatchObject({
      product_id: 'p1',
      state: 'bajo_piso',
      cost: 900,
      floor: 1580,
      margin: 100,
    });
    expect(items[1]).toMatchObject({
      product_id: 'p2',
      state: 'bajo_costo',
      margin: -200,
    });
    expect(audit.json.stats).toMatchObject({
      total: 2,
      with_cost: 2,
      mapped: 1,
      average_margin: -50,
    });
    expect(audit.json.summary).toContain('bajo costo');
    expect(
      rig.admin.calls.find((call) => call.method === 'getPricingAudit')?.args[0]
    ).toMatchObject({ limit: 10, include_archived: false });

    const coverage = await callJson(harness.client, 'pricing_coverage');
    expect(coverage.isError).toBe(false);
    expect(coverage.json).toMatchObject({
      active_products: 2,
      stats: { with_cost: 2, mapped: 1, by_state: { bajo_costo: 1, bajo_piso: 1 } },
    });
    expect(coverage.text).toContain('2/2');
    expect(rig.admin.calls.some((call) => call.method === 'mapPricingProduct')).toBe(false);
  });

  it('pricing_product acepta id o SKU y devuelve evaluación/ofertas', async () => {
    const rig = rigWithPricing();
    harness = await startHarness(rig.ctx);

    const detail = await callJson(harness.client, 'pricing_product', { product_id: 'SKU-1' });
    expect(detail.isError).toBe(false);
    expect(detail.json.product).toMatchObject({ id: 'p1', sku: 'SKU-1', name: 'Toalla Nova' });
    expect(detail.json.evaluation).toMatchObject({ state: 'bajo_piso', floor: 1580 });
    expect(detail.text).toContain('bajo_piso');

    const missing = await callJson(harness.client, 'pricing_product', { product_id: 'nope' });
    expect(missing.isError).toBe(true);
  });

  it('escrituras bloqueadas sin EBANO_ALLOW_WRITES', async () => {
    const rig = rigWithPricing({ allowWrites: false });
    harness = await startHarness(rig.ctx);

    for (const [name, args] of [
      ['pricing_map', { product_id: 'p1', competitor_regular_price: 1500 }],
      ['pricing_record', { product_id: 'p1', manual_cost: 800 }],
      ['pricing_unmap', { product_id: 'p1' }],
      ['pricing_settings', { action: 'update', min_markup_percent: 25 }],
      ['pricing_apply_offer', { product_id: 'p1', discount: 100, confirm: true }],
      ['pricing_revert_offer', { offer_id: 'offer-1', confirm: true }],
    ] as const) {
      const result = await callJson(harness.client, name, args as Record<string, unknown>);
      expect(result.isError, name).toBe(true);
      expect(result.json.error).toMatchObject({ code: 'WRITES_DISABLED' });
    }
    expect(rig.admin.calls.some((call) => call.method === 'mapPricingProduct')).toBe(false);
    expect(rig.admin.calls.some((call) => call.method === 'recordPricingProduct')).toBe(false);
    expect(rig.admin.calls.some((call) => call.method === 'unmapPricingProduct')).toBe(false);
    expect(rig.admin.calls.some((call) => call.method === 'updatePricingSettings')).toBe(false);
    expect(rig.admin.calls.some((call) => call.method === 'applyPricingOffer')).toBe(false);
    expect(rig.admin.calls.some((call) => call.method === 'revertPricingOffer')).toBe(false);
  });

  it('pricing_promos lista promos/riesgo/ofertas y filtra por producto', async () => {
    const rig = rigWithPricing();
    rig.admin.pricingProducts[0] = {
      ...rig.admin.pricingProducts[0],
      competitor_promo_price: 600,
      promo_ends_at: null,
    };
    rig.admin.pricingOffers = [
      {
        offer_id: 'offer-p2',
        product_id: 'p2',
        status: 'applied',
        discount: 100,
        previous_discount: 0,
        catalog_rev_at_apply: 1,
        created_at: '2026-12-27T12:00:00.000Z',
        updated_at: '2026-12-27T12:00:00.000Z',
        applied_at: '2026-12-27T12:00:00.000Z',
        expires_at: '2027-01-10T00:00:00.000Z',
        reverted_at: null,
        error: null,
      },
    ];
    harness = await startHarness(rig.ctx);

    const all = await callJson(harness.client, 'pricing_promos', { limit: 10 });
    expect(all.isError).toBe(false);
    const items = all.json.items as Array<Record<string, unknown>>;
    expect(items.map((entry) => entry.product_id).sort()).toEqual(['p1', 'p2']);
    expect(all.json.offers).toHaveLength(1);
    expect(all.json.outbox).toEqual([]);

    const filtered = await callJson(harness.client, 'pricing_promos', { product_id: 'p2' });
    expect(
      (filtered.json.items as Array<Record<string, unknown>>).map((entry) => entry.product_id)
    ).toEqual(['p2']);
    expect(
      (filtered.json.offers as Array<Record<string, unknown>>).map((entry) => entry.offer_id)
    ).toEqual(['offer-p2']);
  });

  it('pricing_apply_offer y pricing_revert_offer exigen confirm y revierten el descuento', async () => {
    const rig = rigWithPricing({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const noConfirm = await callJson(harness.client, 'pricing_apply_offer', {
      product_id: 'SKU-1',
      discount: 200,
    });
    expect(noConfirm.isError).toBe(true);
    expect(noConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    const applied = await callJson(harness.client, 'pricing_apply_offer', {
      product_id: 'SKU-1',
      discount: 200,
      expires_at: '2027-01-10T00:00:00.000Z',
      confirm: true,
    });
    expect(applied.isError).toBe(false);
    expect(applied.json.offer).toMatchObject({
      product_id: 'p1',
      status: 'applied',
      discount: 200,
      previous_discount: 0,
      expires_at: '2027-01-10T00:00:00.000Z',
    });
    const offerId = (applied.json.offer as { offer_id: string }).offer_id;
    expect(rig.admin.products[0].discount).toBe(200);

    const pastExpiry = await callJson(harness.client, 'pricing_apply_offer', {
      product_id: 'p1',
      discount: 100,
      expires_at: '2020-01-01T00:00:00.000Z',
      confirm: true,
    });
    expect(pastExpiry.isError).toBe(true);

    const revertNoConfirm = await callJson(harness.client, 'pricing_revert_offer', {
      offer_id: offerId,
    });
    expect(revertNoConfirm.isError).toBe(true);
    expect(revertNoConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    const reverted = await callJson(harness.client, 'pricing_revert_offer', {
      offer_id: offerId,
      confirm: true,
    });
    expect(reverted.isError).toBe(false);
    expect(reverted.json.offer).toMatchObject({ offer_id: offerId, status: 'reverted' });
    expect(rig.admin.products[0].discount).toBe(0);

    const again = await callJson(harness.client, 'pricing_revert_offer', {
      offer_id: offerId,
      confirm: true,
    });
    expect(again.isError).toBe(true);
    expect((again.json.error as { message?: string }).message).toContain('revertirse');
  });

  it('pricing_map resuelve SKU, aplica default manual y reintenta una vez tras 409', async () => {
    const rig = rigWithPricing({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const mapped = await callJson(harness.client, 'pricing_map', {
      product_id: 'SKU-2',
      competitor_regular_price: 900,
      competitor_promo_price: 700,
    });
    expect(mapped.isError).toBe(false);
    expect(mapped.json).toMatchObject({
      rev: 1,
      product: {
        product_id: 'p2',
        competitor_source: 'manual',
        competitor_regular_price: 900,
        competitor_promo_price: 700,
      },
      retried: false,
    });

    const original = rig.admin.mapPricingProduct.bind(rig.admin);
    const spy = vi
      .spyOn(rig.admin, 'mapPricingProduct')
      .mockRejectedValueOnce(new AdminApiError(409, 'REV_CONFLICT', 'La revisión cambió'))
      .mockImplementation(original);
    const retried = await callJson(harness.client, 'pricing_map', {
      product_id: 'p1',
      competitor_regular_price: 1500,
    });
    expect(retried.isError).toBe(false);
    expect(retried.json.retried).toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();

    const empty = await callJson(harness.client, 'pricing_map', { product_id: 'p1' });
    expect(empty.isError).toBe(true);
    expect(empty.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });

    const stale = await callJson(harness.client, 'pricing_map', {
      product_id: 'p1',
      competitor_regular_price: 1600,
      expected_rev: 0,
    });
    expect(stale.isError).toBe(true);
    expect((stale.json.error as { message?: string }).message).toContain('revisión');
  });

  it('pricing_record guarda costo manual y pricing_unmap conserva el costo', async () => {
    const rig = rigWithPricing({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const recorded = await callJson(harness.client, 'pricing_record', {
      product_id: 'p1',
      manual_cost: 850,
      landed_cost: 900,
      pack_quantity: 2,
      unit: 'pack',
      cost_source: 'manual',
    });
    expect(recorded.isError).toBe(false);
    expect(recorded.json.product).toMatchObject({
      product_id: 'p1',
      manual_cost: 850,
      landed_cost: 900,
      pack_quantity: 2,
      unit: 'pack',
    });

    const unmapped = await callJson(harness.client, 'pricing_unmap', { product_id: 'p1' });
    expect(unmapped.isError).toBe(false);
    expect(unmapped.json.product).toMatchObject({
      product_id: 'p1',
      competitor_source: 'none',
      manual_cost: 850,
    });
  });

  it('pricing_settings lee sin writes, infiere update con campos y exige writes', async () => {
    const readRig = rigWithPricing({ allowWrites: false });
    harness = await startHarness(readRig.ctx);
    const read = await callJson(harness.client, 'pricing_settings');
    expect(read.isError).toBe(false);
    expect(read.json).toMatchObject({
      rev: 0,
      settings: { min_markup_percent: 20, fixed_fee_clp: 500, stale_after_days: 7 },
    });
    expect(read.text).toContain('20%');
    await harness.close();
    harness = undefined;

    const rig = rigWithPricing({ allowWrites: true });
    harness = await startHarness(rig.ctx);
    const inferred = await callJson(harness.client, 'pricing_settings', {
      min_markup_percent: 25,
      stale_after_days: 14,
    });
    expect(inferred.isError).toBe(false);
    expect(inferred.json).toMatchObject({
      rev: 1,
      settings: { min_markup_percent: 25, fixed_fee_clp: 500, stale_after_days: 14 },
      retried: false,
    });

    const invalid = await callJson(harness.client, 'pricing_settings', {
      action: 'update',
      expected_rev: 1,
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });

    const explicit = await callJson(harness.client, 'pricing_settings', {
      action: 'update',
      expected_rev: 1,
      fixed_fee_clp: 600,
    });
    expect(explicit.isError).toBe(false);
    expect(explicit.json.settings).toMatchObject({ fixed_fee_clp: 600 });
  });
});
