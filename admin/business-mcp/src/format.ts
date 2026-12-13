import type { ProductResponse } from './types.js';

const clp = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});

export function formatClp(value: number): string {
  return clp.format(value);
}

export function effectivePrice(product: Pick<ProductResponse, 'price' | 'discount'>): number {
  return Math.max(0, product.price - product.discount);
}

export function productSummary(product: ProductResponse): Record<string, unknown> {
  return {
    id: product.id ?? product.sku ?? null,
    name: product.name,
    category: product.category,
    price: product.price,
    discount: product.discount,
    effective_price: effectivePrice(product),
    effective_price_clp: formatClp(effectivePrice(product)),
    stock: product.stock,
    archived: product.is_archived,
    rev: product.rev,
  };
}

export function stripUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
