import { describe, expect, test } from 'vitest';
import {
  DEFAULT_PRICING_SETTINGS,
  pricingDocumentSchema,
  pricingProductSchema,
  seedPricingDocument,
  type PricingProduct,
} from '../../src/shared/schemas/pricing.ts';
import {
  effectivePrice,
  evaluateProductPricing,
  findBlockingExpiredOffers,
  findAppliedOffer,
  findExpiringOffers,
  minimumFloor,
  summarizePricingByCategory,
  summarizePricingEvaluations,
} from '../../src/shared/pricing-math.ts';
import { exportPricingCsv, parsePricingCsv } from '../../src/shared/pricing-csv.ts';

const NOW = new Date('2026-12-27T12:00:00.000Z');

function item(overrides: Partial<PricingProduct> = {}): PricingProduct {
  return pricingProductSchema.parse({
    product_id: 'p1',
    competitor_updated_at: NOW.toISOString(),
    ...overrides,
  });
}

describe('pricing schema (plan 296 Fase 2)', () => {
  test('seed usa los defaults confirmados: markup 20% + $500 y stale 7 días', () => {
    const doc = seedPricingDocument(NOW);
    expect(doc.settings).toEqual(DEFAULT_PRICING_SETTINGS);
    expect(doc.settings).toEqual({
      min_markup_percent: 20,
      fixed_fee_clp: 500,
      stale_after_days: 7,
    });
    expect(pricingDocumentSchema.parse(doc)).toMatchObject({
      schema_version: 1,
      rev: 0,
      products: [],
      offers: [],
      outbox: [],
    });
  });

  test('cost_source y competitor_source son campos separados con defaults', () => {
    const parsed = pricingProductSchema.parse({ product_id: 'p1' });
    expect(parsed.cost_source).toBe('manual');
    expect(parsed.competitor_source).toBe('none');
    expect(parsed.pack_quantity).toBe(1);
    expect(parsed.unit).toBe('unidad');
    expect(parsed.tax_included).toBe(true);
    expect(parsed.promo_type).toBe('none');
  });

  test('rechaza product_id duplicado en el documento', () => {
    const doc = seedPricingDocument(NOW);
    doc.products = [item(), item()];
    const result = pricingDocumentSchema.safeParse(doc);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain('product_id duplicado');
  });

  test('rechaza valores fuera de rango y fechas inválidas', () => {
    expect(pricingProductSchema.safeParse({ product_id: 'p1', manual_cost: -1 }).success).toBe(
      false
    );
    expect(pricingProductSchema.safeParse({ product_id: 'p1', pack_quantity: 0 }).success).toBe(
      false
    );
    expect(
      pricingProductSchema.safeParse({ product_id: 'p1', promo_ends_at: 'mañana' }).success
    ).toBe(false);
  });
});

describe('pricing math (plan 296 Fase 2)', () => {
  test.each([
    [0, 500],
    [1, 502],
    [300, 860],
    [333, 900],
    [1000, 1700],
  ])('minimumFloor(%i) = %i con 20%% + 500', (cost, expected) => {
    expect(minimumFloor(cost, DEFAULT_PRICING_SETTINGS)).toBe(expected);
  });

  test('minimumFloor respeta settings personalizados y effectivePrice clampa a 0', () => {
    expect(minimumFloor(1000, { min_markup_percent: 10, fixed_fee_clp: 0 })).toBe(1100);
    expect(effectivePrice(1000, 1500)).toBe(0);
    expect(effectivePrice(1000)).toBe(1000);
  });

  test('manual sin competidor queda no_comparable y calcula piso/margen/descuento máximo', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 1000, discount: 0 },
      item({ manual_cost: 300 }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation).toMatchObject({
      effective_price: 1000,
      cost: 300,
      floor: 860,
      regular_floor: null,
      margin: 700,
      max_discount: 140,
      state: 'no_comparable',
      mapped: false,
      comparable: false,
      warnings: [],
    });
  });

  test('landed_cost pisa manual_cost cuando existe', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 1000 },
      item({ manual_cost: 300, landed_cost: 400 }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation.cost).toBe(400);
    expect(evaluation.floor).toBe(980);
    expect(evaluation.margin).toBe(600);
  });

  test('bajo_costo tiene prioridad y emite warning margen_negativo', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 200 },
      item({ manual_cost: 300 }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation.state).toBe('bajo_costo');
    expect(evaluation.margin).toBe(-100);
    expect(evaluation.warnings).toContain('margen_negativo');
  });

  test('bajo_piso cuando el precio efectivo no alcanza el piso', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 500 },
      item({ manual_cost: 300 }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation.state).toBe('bajo_piso');
    expect(evaluation.max_discount).toBe(0);
  });

  test('competidor Líder con promo activa calcula piso, ofertas y riesgo_fin_promo', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 2000, discount: 0 },
      item({
        cost_source: 'lider',
        competitor_source: 'lider',
        competitor_regular_price: 1500,
        competitor_promo_price: 1200,
        promo_ends_at: '2027-01-02T00:00:00.000Z',
      }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation).toMatchObject({
      promo_active: true,
      cost: 1200,
      floor: 1940,
      regular_floor: 2300,
      margin: 800,
      max_discount: 60,
      competitor_savings: 300,
      offer_100: 1700,
      offer_aggressive: 1940,
      offer_sustainable: 2300,
      risk_end_of_promo: true,
      state: 'riesgo_fin_promo',
    });
    expect(evaluation.warnings).toEqual(['precio_bajo_piso_regular', 'sin_oferta_sostenible']);
  });

  test('promo vencida usa regular_price y no marca riesgo_fin_promo', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 2500 },
      item({
        cost_source: 'lider',
        competitor_source: 'lider',
        competitor_regular_price: 1500,
        competitor_promo_price: 1200,
        promo_ends_at: '2026-12-20T00:00:00.000Z',
      }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation).toMatchObject({
      promo_active: false,
      cost: 1500,
      floor: 2300,
      regular_floor: 2300,
      margin: 1000,
      competitor_savings: 0,
      offer_100: 2500,
      offer_aggressive: 2500,
      offer_sustainable: 2500,
      risk_end_of_promo: false,
      state: 'ok',
    });
  });

  test('promo sin fecha de término queda activa con warning vigencia_desconocida', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 2500 },
      item({
        cost_source: 'lider',
        competitor_source: 'lider',
        competitor_regular_price: 1500,
        competitor_promo_price: 1200,
        promo_ends_at: null,
      }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation.promo_active).toBe(true);
    expect(evaluation.warnings).toContain('vigencia_desconocida');
  });

  test('dato_vencido tras stale_after_days', () => {
    const evaluation = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 2500 },
      item({
        cost_source: 'lider',
        competitor_source: 'lider',
        competitor_regular_price: 1500,
        competitor_updated_at: '2026-12-19T11:59:00.000Z',
      }),
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(evaluation.stale).toBe(true);
    expect(evaluation.state).toBe('dato_vencido');
  });

  test('sin entry (o sin costo) queda sin_mapeo', () => {
    expect(
      evaluateProductPricing(
        { id: 'p1', name: 'Producto', price: 2000 },
        null,
        DEFAULT_PRICING_SETTINGS,
        NOW
      ).state
    ).toBe('sin_mapeo');
    expect(
      evaluateProductPricing(
        { id: 'p1', name: 'Producto', price: 2000 },
        item({ manual_cost: null }),
        DEFAULT_PRICING_SETTINGS,
        NOW
      ).state
    ).toBe('sin_mapeo');
  });

  test('riesgo_fin_promo contra la oferta aplicada, no solo la tentativa (plan 296 F3a)', () => {
    const entry = item({
      cost_source: 'manual',
      manual_cost: 500,
      competitor_source: 'manual',
      competitor_regular_price: 2000,
      competitor_promo_price: 1500,
      promo_ends_at: '2027-01-02T00:00:00.000Z',
    });
    const tentative = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 3200, discount: 0 },
      entry,
      DEFAULT_PRICING_SETTINGS,
      NOW
    );
    expect(tentative.offer_aggressive).toBe(2700);
    expect(tentative.regular_floor).toBe(2900);
    expect(tentative.risk_end_of_promo).toBe(true);
    expect(tentative.state).toBe('riesgo_fin_promo');

    const appliedOffer = {
      offer_id: 'offer-1',
      product_id: 'p1',
      status: 'applied',
      discount: 200,
      expires_at: null,
    };
    const appliedSafe = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 3200, discount: 200 },
      entry,
      DEFAULT_PRICING_SETTINGS,
      NOW,
      [appliedOffer]
    );
    expect(appliedSafe.effective_price).toBe(3000);
    expect(appliedSafe.risk_end_of_promo).toBe(false);
    expect(appliedSafe.state).toBe('ok');

    const appliedRisky = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 3200, discount: 600 },
      entry,
      DEFAULT_PRICING_SETTINGS,
      NOW,
      [{ ...appliedOffer, discount: 600 }]
    );
    expect(appliedRisky.effective_price).toBe(2600);
    expect(appliedRisky.risk_end_of_promo).toBe(true);
    expect(appliedRisky.state).toBe('riesgo_fin_promo');

    // Una oferta cuyo descuento ya no coincide con el catálogo no cuenta como
    // aplicada: se evalúa la tentativa.
    expect(findAppliedOffer([appliedOffer], 'p1', 600)).toBeNull();
    const mismatched = evaluateProductPricing(
      { id: 'p1', name: 'Producto', price: 3200, discount: 600 },
      entry,
      DEFAULT_PRICING_SETTINGS,
      NOW,
      [appliedOffer]
    );
    expect(mismatched.risk_end_of_promo).toBe(true);
  });

  test('findBlockingExpiredOffers bloquea applied vencida por reloj y expired sin revertir', () => {
    const offers = [
      {
        offer_id: 'future',
        product_id: 'p1',
        status: 'applied',
        discount: 100,
        expires_at: '2027-01-01T00:00:00.000Z',
      },
      {
        offer_id: 'past',
        product_id: 'p2',
        status: 'applied',
        discount: 100,
        expires_at: '2026-12-26T00:00:00.000Z',
      },
      {
        offer_id: 'expired',
        product_id: 'p3',
        status: 'expired',
        discount: 100,
        expires_at: null,
      },
      {
        offer_id: 'reverted',
        product_id: 'p4',
        status: 'reverted',
        discount: 100,
        expires_at: '2026-12-26T00:00:00.000Z',
      },
      {
        offer_id: 'open',
        product_id: 'p5',
        status: 'applied',
        discount: 100,
        expires_at: null,
      },
    ];
    expect(findBlockingExpiredOffers(offers, NOW).map((offer) => offer.offer_id)).toEqual([
      'past',
      'expired',
    ]);
  });

  test('summarizePricingByCategory agrupa por categoría, bucket sin categoría y totales cuadran', () => {
    const evaluations = [
      evaluateProductPricing(
        { id: 'p1', name: 'A', category: 'aseo', price: 1000 },
        item({ product_id: 'p1', manual_cost: 300 }),
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
      evaluateProductPricing(
        { id: 'p2', name: 'B', category: 'aseo', price: 500 },
        item({ product_id: 'p2', manual_cost: 300 }),
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
      evaluateProductPricing(
        { id: 'p3', name: 'C', category: '  ', price: 2000 },
        null,
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
      evaluateProductPricing(
        { id: 'p4', name: 'D', category: 'despensa', price: 2500 },
        null,
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
    ];
    const byCategory = summarizePricingByCategory(evaluations);
    expect(byCategory.map((entry) => entry.category)).toEqual([
      '(sin categoría)',
      'aseo',
      'despensa',
    ]);
    expect(byCategory[1].summary).toMatchObject({
      total: 2,
      with_cost: 2,
      by_state: { bajo_piso: 1, no_comparable: 1 },
      average_margin: 450,
    });
    expect(byCategory[0].summary).toMatchObject({ total: 1, with_cost: 0, average_margin: null });
    const totals = byCategory.reduce(
      (acc, entry) => ({
        total: acc.total + entry.summary.total,
        with_cost: acc.with_cost + entry.summary.with_cost,
        mapped: acc.mapped + entry.summary.mapped,
      }),
      { total: 0, with_cost: 0, mapped: 0 }
    );
    const global = summarizePricingEvaluations(evaluations);
    expect(totals).toEqual({
      total: global.total,
      with_cost: global.with_cost,
      mapped: global.mapped,
    });
  });

  test('findExpiringOffers ventana 72 h: solo applied futura dentro de ventana', () => {
    const offers = [
      {
        offer_id: 'soon',
        product_id: 'p1',
        status: 'applied',
        discount: 100,
        expires_at: '2026-12-28T12:00:00.000Z',
      },
      {
        offer_id: 'later',
        product_id: 'p1',
        status: 'applied',
        discount: 100,
        expires_at: '2027-01-05T00:00:00.000Z',
      },
      {
        offer_id: 'past',
        product_id: 'p1',
        status: 'applied',
        discount: 100,
        expires_at: '2026-12-27T11:00:00.000Z',
      },
      {
        offer_id: 'open',
        product_id: 'p1',
        status: 'applied',
        discount: 100,
        expires_at: null,
      },
      {
        offer_id: 'reverted',
        product_id: 'p1',
        status: 'reverted',
        discount: 100,
        expires_at: '2026-12-28T00:00:00.000Z',
      },
      {
        offer_id: 'expired',
        product_id: 'p1',
        status: 'expired',
        discount: 100,
        expires_at: '2026-12-28T00:00:00.000Z',
      },
    ];
    expect(findExpiringOffers(offers, NOW).map((offer) => offer.offer_id)).toEqual(['soon']);
  });

  test('summary agrega cobertura, frescura, estados y margen promedio', () => {
    const evaluations = [
      evaluateProductPricing(
        { id: 'p1', name: 'A', price: 1000 },
        item({ manual_cost: 300 }),
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
      evaluateProductPricing(
        { id: 'p2', name: 'B', price: 500 },
        item({ product_id: 'p2', manual_cost: 300 }),
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
      evaluateProductPricing(
        { id: 'p3', name: 'C', price: 2500 },
        null,
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
      evaluateProductPricing(
        { id: 'p4', name: 'D', price: 2500 },
        item({
          product_id: 'p4',
          cost_source: 'lider',
          competitor_source: 'lider',
          competitor_regular_price: 1500,
          competitor_updated_at: '2026-12-19T11:59:00.000Z',
        }),
        DEFAULT_PRICING_SETTINGS,
        NOW
      ),
    ];
    expect(summarizePricingEvaluations(evaluations)).toEqual({
      total: 4,
      with_cost: 3,
      mapped: 1,
      comparable: 1,
      fresh: 0,
      stale: 1,
      by_state: {
        bajo_costo: 0,
        bajo_piso: 1,
        riesgo_fin_promo: 0,
        dato_vencido: 1,
        sin_mapeo: 1,
        no_comparable: 1,
        ok: 0,
      },
      average_margin: 633,
    });
  });
});

describe('pricing CSV (plan 296 Fase 2)', () => {
  test('exporta y re-importa un mapeo con comas, comillas y saltos de línea', () => {
    const doc = seedPricingDocument(NOW);
    doc.products = [
      item({
        product_id: 'p1',
        manual_cost: 450,
        unit: 'paquete',
        notes: 'costo "real", incluye flete\nsegunda línea',
        competitor_regular_price: 1200,
        competitor_promo_price: 999,
        promo_ends_at: '2027-01-10T00:00:00.000Z',
      }),
    ];
    const csv = exportPricingCsv(doc);
    const parsed = parsePricingCsv(csv);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.items).toEqual(doc.products);
    }
  });

  test('neutraliza fórmulas de planilla en celdas exportadas (plan 319)', () => {
    const doc = seedPricingDocument(NOW);
    doc.products = [
      item({
        product_id: 'p1',
        competitor_name: '+LÍDER',
        unit: '@unidad',
        notes: '=HYPERLINK("http://x","click")',
      }),
    ];
    const csv = exportPricingCsv(doc);
    expect(csv).toContain("'+LÍDER");
    expect(csv).toContain("'@unidad");
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('""http://x""');
    expect(csv).not.toMatch(/,=HYPERLINK|,\+LÍDER|,@unidad/);
  });

  test('importa filas nuevas con defaults y reporta errores de validación', () => {
    const ok = parsePricingCsv(
      'product_id,manual_cost,pack_quantity,tax_included,competitor_source\np9,300,,false,manual\n'
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.items[0]).toMatchObject({
        product_id: 'p9',
        manual_cost: 300,
        pack_quantity: 1,
        tax_included: false,
        competitor_source: 'manual',
      });
    }

    expect(parsePricingCsv('manual_cost\n300\n').ok).toBe(false);
    const bad = parsePricingCsv('product_id,manual_cost\np1,abc\n');
    expect(bad.ok).toBe(false);
    const duplicate = parsePricingCsv('product_id\np1\np1\n');
    expect(duplicate.ok).toBe(false);
  });
});
