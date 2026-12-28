// Plan 296 Fase 2: fórmulas puras de precios/márgenes/ofertas (sin I/O).
// Reglas confirmadas por el dueño (2026-12-27): piso = ceil(costo * 1.20) + 500
// (markup sobre costo), pass-through 100% del ahorro del competidor nunca bajo
// el piso, y oferta sostenible contra el piso regular.
import type { PricingProduct, PricingSettings } from './schemas/pricing.ts';

export interface PricingCatalogProductLike {
  id?: string;
  sku?: string;
  name: string;
  category?: string;
  price: number;
  discount?: number;
  is_archived?: boolean;
}

export const PRICING_STATES = [
  'bajo_costo',
  'bajo_piso',
  'riesgo_fin_promo',
  'dato_vencido',
  'sin_mapeo',
  'no_comparable',
  'ok',
] as const;
export type PricingState = (typeof PRICING_STATES)[number];

export const PRICING_WARNINGS = [
  'vigencia_desconocida',
  'precio_bajo_piso_regular',
  'sin_oferta_sostenible',
  'margen_negativo',
] as const;
export type PricingWarning = (typeof PRICING_WARNINGS)[number];

export interface PricingEvaluation {
  product_id: string;
  name: string;
  category: string;
  price: number;
  discount: number;
  effective_price: number;
  cost: number | null;
  floor: number | null;
  regular_floor: number | null;
  margin: number | null;
  max_discount: number | null;
  competitor_savings: number;
  offer_100: number;
  offer_aggressive: number | null;
  offer_sustainable: number | null;
  promo_active: boolean;
  risk_end_of_promo: boolean;
  state: PricingState;
  warnings: PricingWarning[];
  mapped: boolean;
  comparable: boolean;
  stale: boolean;
  cost_source: PricingProduct['cost_source'] | null;
  competitor_source: PricingProduct['competitor_source'] | null;
  pack_quantity: number | null;
  unit: string | null;
}

export interface PricingSummary {
  total: number;
  with_cost: number;
  mapped: number;
  comparable: number;
  fresh: number;
  stale: number;
  by_state: Record<PricingState, number>;
  average_margin: number | null;
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function effectivePrice(price: number, discount = 0): number {
  return Math.max(0, price - (discount ?? 0));
}

/** Piso mínimo: ceil(costo * (1 + markup%)) + cargo fijo CLP. */
export function minimumFloor(
  cost: number,
  settings: Pick<PricingSettings, 'min_markup_percent' | 'fixed_fee_clp'>
): number {
  return Math.ceil((cost * (100 + settings.min_markup_percent)) / 100) + settings.fixed_fee_clp;
}

export function productIdOf(product: PricingCatalogProductLike): string {
  return product.id ?? product.sku ?? product.name;
}

export interface PricingOfferLike {
  offer_id: string;
  product_id: string;
  status: string;
  discount: number;
  expires_at: string | null;
}

export const PRICING_OFFER_EXPIRING_HOURS = 72;

export interface BlockingPricingOffer {
  offer_id: string;
  product_id: string;
  status: string;
  expires_at: string | null;
}

export interface PricingCategorySummary {
  category: string;
  summary: PricingSummary;
}

/**
 * Ofertas que bloquean `publish` (plan 296 Fase 3a): una oferta marcada
 * `expired` sin revertir, o una `applied` cuya vigencia ya venció según reloj
 * (aunque todavía no se haya reconciliado el estado persistido).
 */
export function findBlockingExpiredOffers(
  offers: PricingOfferLike[],
  now: Date
): BlockingPricingOffer[] {
  return offers
    .filter(
      (offer) =>
        offer.status === 'expired' ||
        (offer.status === 'applied' &&
          offer.expires_at !== null &&
          Date.parse(offer.expires_at) <= now.getTime())
    )
    .map(({ offer_id, product_id, status, expires_at }) => ({
      offer_id,
      product_id,
      status,
      expires_at,
    }));
}

/**
 * Ofertas aplicadas que vencen dentro de la ventana de recordatorio
 * (plan 296 Fase 4a; default 72 h). Derivado, sin persistencia.
 */
export function findExpiringOffers(
  offers: PricingOfferLike[],
  now: Date,
  windowHours: number = PRICING_OFFER_EXPIRING_HOURS
): BlockingPricingOffer[] {
  const limit = now.getTime() + windowHours * 60 * 60 * 1000;
  return offers
    .filter((offer) => {
      if (offer.status !== 'applied' || offer.expires_at === null) return false;
      const expiresAt = Date.parse(offer.expires_at);
      return Number.isFinite(expiresAt) && expiresAt > now.getTime() && expiresAt <= limit;
    })
    .map(({ offer_id, product_id, status, expires_at }) => ({
      offer_id,
      product_id,
      status,
      expires_at,
    }));
}

/**
 * Oferta efectivamente aplicada al catálogo: su descuento coincide con el
 * `discount` actual del producto y sigue en estado applied/expired (sin
 * revertir). Se usa para evaluar `riesgo_fin_promo` contra el precio aplicado.
 */
export function findAppliedOffer(
  offers: PricingOfferLike[],
  productId: string,
  catalogDiscount: number
): PricingOfferLike | null {
  for (let index = offers.length - 1; index >= 0; index -= 1) {
    const offer = offers[index];
    if (offer.product_id !== productId) continue;
    if (offer.status !== 'applied' && offer.status !== 'expired') continue;
    if (offer.discount !== catalogDiscount) continue;
    return offer;
  }
  return null;
}

export function evaluateProductPricing(
  product: PricingCatalogProductLike,
  item: PricingProduct | null | undefined,
  settings: PricingSettings,
  now: Date = new Date(),
  offers: PricingOfferLike[] = []
): PricingEvaluation {
  const discount = nonNegativeNumber(product.discount) ?? 0;
  const effective = effectivePrice(product.price, discount);
  const base: PricingEvaluation = {
    product_id: productIdOf(product),
    name: product.name,
    category: product.category ?? '',
    price: product.price,
    discount,
    effective_price: effective,
    cost: null,
    floor: null,
    regular_floor: null,
    margin: null,
    max_discount: null,
    competitor_savings: 0,
    offer_100: effective,
    offer_aggressive: null,
    offer_sustainable: null,
    promo_active: false,
    risk_end_of_promo: false,
    state: 'sin_mapeo',
    warnings: [],
    mapped: false,
    comparable: false,
    stale: false,
    cost_source: item?.cost_source ?? null,
    competitor_source: item?.competitor_source ?? null,
    pack_quantity: item?.pack_quantity ?? null,
    unit: item?.unit ?? null,
  };
  if (!item) {
    return base;
  }

  const mapped = item.competitor_source !== 'none';
  const regularPrice = mapped ? nonNegativeNumber(item.competitor_regular_price) : null;
  const promoPrice = mapped ? nonNegativeNumber(item.competitor_promo_price) : null;
  const promoEnd = item.promo_ends_at ? Date.parse(item.promo_ends_at) : null;
  const promoActive =
    promoPrice !== null &&
    (promoEnd === null || !Number.isFinite(promoEnd) || promoEnd > now.getTime());

  let cost: number | null;
  if (item.cost_source === 'lider') {
    cost = promoActive ? promoPrice : regularPrice;
  } else {
    cost = nonNegativeNumber(item.landed_cost) ?? nonNegativeNumber(item.manual_cost);
  }

  const floor = cost !== null ? minimumFloor(cost, settings) : null;
  const regularFloor = regularPrice !== null ? minimumFloor(regularPrice, settings) : null;
  const margin = cost !== null ? effective - cost : null;
  const maxDiscount = floor !== null ? Math.max(0, effective - floor) : null;
  const competitorSavings =
    promoActive && regularPrice !== null && promoPrice !== null
      ? Math.max(0, regularPrice - promoPrice)
      : 0;
  const offer100 = effective - competitorSavings;
  const offerAggressive = floor !== null ? Math.max(offer100, floor) : null;
  const offerSustainable =
    regularFloor !== null ? Math.max(effective - competitorSavings, regularFloor) : null;
  const appliedOffer = findAppliedOffer(offers, base.product_id, discount);
  // Plan 296 Fase 3a: si hay oferta aplicada al catálogo, el riesgo se mide
  // contra su precio efectivo real; si no, contra la oferta agresiva tentativa.
  const riskEndOfPromo =
    promoActive &&
    regularFloor !== null &&
    (appliedOffer !== null
      ? effective < regularFloor
      : offerAggressive !== null && offerAggressive < regularFloor);

  const updatedAt = item.competitor_updated_at ? Date.parse(item.competitor_updated_at) : NaN;
  const comparable = mapped && regularPrice !== null && cost !== null;
  const stale =
    mapped &&
    cost !== null &&
    (!Number.isFinite(updatedAt) ||
      now.getTime() - updatedAt > settings.stale_after_days * 24 * 60 * 60 * 1000);

  const warnings: PricingWarning[] = [];
  if (promoPrice !== null && !item.promo_ends_at) warnings.push('vigencia_desconocida');
  if (regularFloor !== null && effective < regularFloor) {
    warnings.push('precio_bajo_piso_regular');
  }
  if (
    promoActive &&
    regularFloor !== null &&
    offerSustainable !== null &&
    offerSustainable >= effective
  ) {
    warnings.push('sin_oferta_sostenible');
  }
  if (margin !== null && margin < 0) warnings.push('margen_negativo');

  let state: PricingState;
  if (cost === null) {
    state = 'sin_mapeo';
  } else if (margin !== null && margin < 0) {
    state = 'bajo_costo';
  } else if (floor !== null && effective < floor) {
    state = 'bajo_piso';
  } else if (riskEndOfPromo) {
    state = 'riesgo_fin_promo';
  } else if (stale) {
    state = 'dato_vencido';
  } else if (!comparable) {
    state = 'no_comparable';
  } else {
    state = 'ok';
  }

  return {
    ...base,
    cost,
    floor,
    regular_floor: regularFloor,
    margin,
    max_discount: maxDiscount,
    competitor_savings: competitorSavings,
    offer_100: offer100,
    offer_aggressive: offerAggressive,
    offer_sustainable: offerSustainable,
    promo_active: promoActive,
    risk_end_of_promo: riskEndOfPromo,
    state,
    warnings,
    mapped,
    comparable,
    stale,
  };
}

export function summarizePricingEvaluations(evaluations: PricingEvaluation[]): PricingSummary {
  const byState = Object.fromEntries(PRICING_STATES.map((state) => [state, 0])) as Record<
    PricingState,
    number
  >;
  let withCost = 0;
  let mapped = 0;
  let comparable = 0;
  let fresh = 0;
  let stale = 0;
  let marginSum = 0;
  let marginCount = 0;
  for (const evaluation of evaluations) {
    byState[evaluation.state] += 1;
    if (evaluation.cost !== null) withCost += 1;
    if (evaluation.mapped) mapped += 1;
    if (evaluation.comparable) comparable += 1;
    if (evaluation.comparable && !evaluation.stale) fresh += 1;
    if (evaluation.stale) stale += 1;
    if (evaluation.margin !== null) {
      marginSum += evaluation.margin;
      marginCount += 1;
    }
  }
  return {
    total: evaluations.length,
    with_cost: withCost,
    mapped,
    comparable,
    fresh,
    stale,
    by_state: byState,
    average_margin: marginCount > 0 ? Math.round(marginSum / marginCount) : null,
  };
}

/**
 * Desglose por categoría sobre las mismas evaluaciones (plan 296 Fase 4a).
 * Categoría vacía/nula cae en `(sin categoría)`; orden estable es-CL.
 */
export function summarizePricingByCategory(
  evaluations: PricingEvaluation[]
): PricingCategorySummary[] {
  const groups = new Map<string, PricingEvaluation[]>();
  for (const evaluation of evaluations) {
    const category = evaluation.category.trim() || '(sin categoría)';
    const bucket = groups.get(category);
    if (bucket) bucket.push(evaluation);
    else groups.set(category, [evaluation]);
  }
  return [...groups.entries()]
    .map(([category, items]) => ({
      category,
      summary: summarizePricingEvaluations(items),
    }))
    .sort((left, right) => left.category.localeCompare(right.category, 'es'));
}
