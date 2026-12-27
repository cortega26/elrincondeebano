// Plan 296 Fase 2: dominio privado de precios, costos, competencia y ofertas.
// Los datos viven en data/.pricing/pricing.json (gitignored, 0600): nunca se
// publican en product_data.json, dist/ ni el manifiesto de publicación.
import { z } from 'zod';

export const PRICING_SCHEMA_VERSION = 1 as const;
export const PRICING_CURRENCY = 'CLP' as const;

export const PRICING_COST_SOURCES = ['manual', 'lider'] as const;
export const PRICING_COMPETITOR_SOURCES = ['none', 'manual', 'lider'] as const;
export const PRICING_PROMO_TYPES = ['none', 'price_drop', 'percent', 'multi_buy'] as const;
export const PRICING_OFFER_STATUSES = [
  'pending',
  'applied',
  'expired',
  'reverted',
  'failed',
] as const;
export const PRICING_OUTBOX_ACTIONS = ['apply_offer', 'revert_offer'] as const;

const clpField = z.number().int().nonnegative().max(100_000_000);
const nullableClp = clpField.nullable().default(null);
const nullableIso = z.iso.datetime().nullable().default(null);
const nullableText = (max: number) => z.string().trim().max(max).nullable().default(null);

// Defaults confirmados con el dueño (plan 296, 2026-12-27): markup sobre costo
// 20% + $500 CLP fijo. `stale_after_days` marca dato_vencido en la auditoría.
export const pricingSettingsSchema = z.object({
  min_markup_percent: z.number().min(0).max(1000).default(20),
  fixed_fee_clp: z.number().int().nonnegative().max(1_000_000).default(500),
  stale_after_days: z.number().int().min(1).max(365).default(7),
});
export type PricingSettings = z.infer<typeof pricingSettingsSchema>;

export const pricingSettingsInputSchema = pricingSettingsSchema.partial();
export type PricingSettingsInput = z.infer<typeof pricingSettingsInputSchema>;

export const pricingProductSchema = z.object({
  product_id: z.string().trim().min(1).max(100),
  cost_source: z.enum(PRICING_COST_SOURCES).default('manual'),
  // Costo manual en CLP; `landed_cost` (si existe) es el costo puesto en tienda
  // que usa la fórmula. `tax_included` documenta si el monto lo incluye.
  manual_cost: nullableClp,
  landed_cost: nullableClp,
  tax_included: z.boolean().default(true),
  pack_quantity: z.number().int().positive().max(10_000).default(1),
  unit: z.string().trim().min(1).max(40).default('unidad'),
  competitor_source: z.enum(PRICING_COMPETITOR_SOURCES).default('none'),
  competitor_name: nullableText(80),
  competitor_ean: nullableText(32),
  competitor_sku: nullableText(64),
  competitor_url: nullableText(300),
  competitor_regular_price: nullableClp,
  competitor_promo_price: nullableClp,
  promo_type: z.enum(PRICING_PROMO_TYPES).default('none'),
  promo_limit_qty: z.number().int().positive().max(10_000).nullable().default(null),
  promo_ends_at: nullableIso,
  competitor_updated_at: nullableIso,
  notes: nullableText(500),
});
export type PricingProduct = z.infer<typeof pricingProductSchema>;

export const pricingOfferSchema = z.object({
  offer_id: z.string().min(1).max(100),
  product_id: z.string().min(1).max(100),
  status: z.enum(PRICING_OFFER_STATUSES),
  discount: clpField,
  previous_discount: clpField,
  catalog_rev_at_apply: z.number().int().nonnegative().nullable().default(null),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  applied_at: nullableIso,
  expires_at: nullableIso,
  reverted_at: nullableIso,
  error: nullableText(500),
});
export type PricingOffer = z.infer<typeof pricingOfferSchema>;

export const pricingOutboxSchema = z.object({
  id: z.string().min(1).max(100),
  offer_id: z.string().min(1).max(100),
  action: z.enum(PRICING_OUTBOX_ACTIONS),
  status: z.enum(['pending', 'done', 'failed']),
  attempts: z.number().int().nonnegative().default(0),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  error: nullableText(500),
});
export type PricingOutboxEntry = z.infer<typeof pricingOutboxSchema>;

export const pricingDocumentBaseSchema = z.object({
  schema_version: z.literal(PRICING_SCHEMA_VERSION),
  rev: z.number().int().nonnegative().default(0),
  updated_at: z.iso.datetime(),
  settings: pricingSettingsSchema,
  products: z.array(pricingProductSchema).max(5000).default([]),
  offers: z.array(pricingOfferSchema).max(2000).default([]),
  outbox: z.array(pricingOutboxSchema).max(2000).default([]),
});

export const pricingDocumentSchema = pricingDocumentBaseSchema.superRefine((doc, ctx) => {
  const seen = new Set<string>();
  for (let i = 0; i < doc.products.length; i += 1) {
    const id = doc.products[i].product_id;
    if (seen.has(id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['products', i, 'product_id'],
        message: `product_id duplicado en pricing: ${id}`,
      });
    }
    seen.add(id);
  }
});
export type PricingDocument = z.infer<typeof pricingDocumentSchema>;

export const DEFAULT_PRICING_SETTINGS: PricingSettings = Object.freeze({
  min_markup_percent: 20,
  fixed_fee_clp: 500,
  stale_after_days: 7,
});

export function seedPricingDocument(now: Date = new Date()): PricingDocument {
  return {
    schema_version: PRICING_SCHEMA_VERSION,
    rev: 0,
    updated_at: now.toISOString(),
    settings: { ...DEFAULT_PRICING_SETTINGS },
    products: [],
    offers: [],
    outbox: [],
  };
}

export const PRICING_MUTABLE_FIELDS = [
  'cost_source',
  'manual_cost',
  'landed_cost',
  'tax_included',
  'pack_quantity',
  'unit',
  'competitor_source',
  'competitor_name',
  'competitor_ean',
  'competitor_sku',
  'competitor_url',
  'competitor_regular_price',
  'competitor_promo_price',
  'promo_type',
  'promo_limit_qty',
  'promo_ends_at',
  'competitor_updated_at',
  'notes',
] as const;

export type PricingMutableField = (typeof PRICING_MUTABLE_FIELDS)[number];
