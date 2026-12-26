// Plan 306: single effective-price helper for the admin web package.
// List/get responses carry the server-derived discounted_price; the local
// formula is only the fallback for payloads that omit it (e.g. live form
// preview).
export function effectivePrice(product: {
  price?: number | null;
  discount?: number | null;
  discounted_price?: number | null;
}): number {
  if (typeof product.discounted_price === 'number' && Number.isFinite(product.discounted_price)) {
    return product.discounted_price;
  }
  return Math.max(0, (product.price ?? 0) - (product.discount ?? 0));
}
