import { afterEach, describe, expect, it } from 'vitest';
import { effectivePrice, productSummary } from '../src/format.js';
import { makeProduct } from './fakes.js';
import { callJson, makeRig, startHarness, type Harness } from './harness.js';

let harness: Harness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

describe('precio efectivo del MCP (plan 306)', () => {
  it('effectivePrice prefiere el discounted_price derivado por el server', () => {
    expect(effectivePrice({ price: 2000, discount: 200, discounted_price: 1234 })).toBe(1234);
  });

  it('effectivePrice cae al cálculo local solo si discounted_price falta o no es finito', () => {
    expect(effectivePrice({ price: 2000, discount: 200 })).toBe(1800);
    expect(effectivePrice({ price: 2000, discount: 200, discounted_price: null })).toBe(1800);
    expect(effectivePrice({ price: 2000, discount: 200, discounted_price: Number.NaN })).toBe(1800);
  });

  it('effectivePrice absorbe discount ausente y no devuelve negativos', () => {
    expect(effectivePrice({ price: 2000 })).toBe(2000);
    expect(effectivePrice({ price: 500, discount: 900 })).toBe(0);
  });

  it('productSummary usa el discounted_price del server aunque difiera del cálculo local', () => {
    const summary = productSummary({
      ...makeProduct({ price: 2000, discount: 200 }),
      discounted_price: 1234,
    });

    expect(summary).toMatchObject({
      price: 2000,
      discount: 200,
      effective_price: 1234,
    });
  });

  it('product_search expone el precio efectivo enviado por el admin', async () => {
    const product = makeProduct({ id: 'p1', price: 2000, discount: 200 });
    product.discounted_price = 1234;
    const rig = makeRig({ products: [product] });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_search', { q: 'toalla' });
    const items = result.json.items as Array<Record<string, unknown>>;

    expect(result.isError).toBe(false);
    expect(items[0]).toMatchObject({ id: 'p1', effective_price: 1234 });
  });
});
