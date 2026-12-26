import type { Product } from './types.js';

const clp = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});

export function formatClp(value: number): string {
  return clp.format(value);
}

// Plan 306: prefer the server-derived discounted_price; local arithmetic is
// only the fallback for responses that omit it (e.g. create/edit envelopes).
export function effectivePrice(product: {
  price?: number;
  discount?: number;
  discounted_price?: number | null;
}): number {
  if (typeof product.discounted_price === 'number' && Number.isFinite(product.discounted_price)) {
    return product.discounted_price;
  }
  return Math.max(0, (product.price ?? 0) - (product.discount ?? 0));
}

export function productSummary(
  product: Product & { discounted_price?: number; discount_percentage?: number }
): Record<string, unknown> {
  const price = effectivePrice(product);
  return {
    id: product.id ?? product.sku ?? null,
    name: product.name,
    category: product.category,
    price: product.price,
    discount: product.discount,
    effective_price: price,
    effective_price_clp: formatClp(price),
    stock: product.stock,
    archived: product.is_archived,
    rev: product.rev,
  };
}

export function stripUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
