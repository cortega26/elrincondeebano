import { describe, expect, test } from 'vitest';
import { effectivePrice } from '@web/app/pricing.ts';

describe('effectivePrice del admin web (plan 306)', () => {
  test('prefiere el discounted_price derivado por el server', () => {
    expect(effectivePrice({ price: 5000, discount: 1000, discounted_price: 3500 })).toBe(3500);
  });

  test('usa la fórmula local cuando discounted_price falta o no es finito', () => {
    expect(effectivePrice({ price: 5000, discount: 1000 })).toBe(4000);
    expect(effectivePrice({ price: 5000, discount: 1000, discounted_price: null })).toBe(4000);
    expect(effectivePrice({ price: 5000, discount: 1000, discounted_price: Number.NaN })).toBe(
      4000
    );
  });

  test('absorbe discount ausente y clampa en cero', () => {
    expect(effectivePrice({ price: 5000 })).toBe(5000);
    expect(effectivePrice({ price: 1000, discount: 1500 })).toBe(0);
    expect(effectivePrice({})).toBe(0);
  });
});
