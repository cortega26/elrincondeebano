import type { PricingRepository } from '../repositories/pricingRepository.ts';
import { findBlockingExpiredOffers } from '../../shared/pricing-math.ts';

// Plan 296 Fase 3a: gate de publicación por ofertas vencidas sin revertir.
// - pricing.json ausente => documento seed sin ofertas => permite publicar.
// - pricing.json ilegible => fail-closed con mensaje accionable.
// - oferta vencida => bloquea con offer_id/product_id, nunca costos ni márgenes.

export interface PricingOfferGateCheck {
  name: 'pricing-offers';
  status: 'pass' | 'fail';
  message: string;
}

export interface PricingOfferGateResult {
  ok: boolean;
  code?: 'PRICING_OFFERS_EXPIRED' | 'PRICING_UNREADABLE';
  check: PricingOfferGateCheck;
  errors: string[];
  offers?: Array<{ offer_id: string; product_id: string }>;
}

const PASS_CHECK: PricingOfferGateCheck = {
  name: 'pricing-offers',
  status: 'pass',
  message: 'Sin ofertas de precio vencidas sin revertir',
};

function unreadableResult(): PricingOfferGateResult {
  const message = 'No se pudo leer el documento de precios; publicación bloqueada.';
  return {
    ok: false,
    code: 'PRICING_UNREADABLE',
    check: {
      name: 'pricing-offers',
      status: 'fail',
      message: 'No se pudo leer data/.pricing/pricing.json',
    },
    errors: [message],
  };
}

export function evaluatePricingOfferGate(
  pricingRepo: Pick<PricingRepository, 'read'>,
  now: Date
): PricingOfferGateResult {
  let doc;
  try {
    doc = pricingRepo.read();
  } catch {
    return unreadableResult();
  }

  const blocking = findBlockingExpiredOffers(doc.offers, now);
  if (blocking.length === 0) {
    return { ok: true, check: { ...PASS_CHECK }, errors: [] };
  }

  const ids = blocking.map((offer) => offer.offer_id).join(', ');
  const detail = blocking
    .map((offer) => `${offer.offer_id} (producto ${offer.product_id})`)
    .join(', ');
  return {
    ok: false,
    code: 'PRICING_OFFERS_EXPIRED',
    check: {
      name: 'pricing-offers',
      status: 'fail',
      message: `${blocking.length} oferta(s) vencida(s) sin revertir: ${ids}`,
    },
    errors: [
      `Hay ${blocking.length} oferta(s) de precio vencida(s) sin revertir: ${detail}. Revierte cada oferta en /pricing → Ajustes (o con pricing_revert_offer) antes de publicar.`,
    ],
    offers: blocking.map(({ offer_id, product_id }) => ({ offer_id, product_id })),
  };
}
