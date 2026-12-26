export const WHATSAPP_NUMBER = '56951118901';

export function formatCurrency(value: unknown): string {
  const parsed = Number(value);
  const amount = Number.isFinite(parsed) ? parsed : 0;

  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    minimumFractionDigits: 0,
  }).format(amount);
}

// Plan 306: single effective-price formula for the Astro package. Callers
// pass their already-guarded numeric price/discount (legacy JSON can omit
// discount); missing discount is absorbed as 0 and the result never goes
// negative.
export function effectivePrice(price: number, discount?: number | null): number {
  return Math.max(0, price - (discount ?? 0));
}
