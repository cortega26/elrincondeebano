import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { evaluatePricingOfferGate } from '../../src/server/services/pricingOfferGate.ts';
import {
  PricingRepository,
  PRICING_RELATIVE_PATH,
} from '../../src/server/repositories/pricingRepository.ts';
import {
  DEFAULT_PRICING_SETTINGS,
  type PricingDocument,
  type PricingOffer,
} from '../../src/shared/schemas/pricing.ts';

const NOW = new Date('2026-12-27T12:00:00.000Z');

function makeRepo(doc?: PricingDocument): {
  dir: string;
  repo: PricingRepository;
} {
  const dir = mkdtempSync(resolve(tmpdir(), 'pricing-gate-'));
  mkdirSync(resolve(dir, 'data', '.pricing'), { recursive: true });
  if (doc) writeFileSync(resolve(dir, PRICING_RELATIVE_PATH), JSON.stringify(doc));
  return { dir, repo: new PricingRepository(dir) };
}

function offer(overrides: Partial<PricingOffer> = {}): PricingOffer {
  return {
    offer_id: 'offer-1',
    product_id: 'p1',
    status: 'applied',
    discount: 100,
    previous_discount: 0,
    catalog_rev_at_apply: 1,
    created_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    applied_at: NOW.toISOString(),
    expires_at: '2026-12-28T00:00:00.000Z',
    reverted_at: null,
    error: null,
    ...overrides,
  };
}

function docWith(offers: PricingOffer[]): PricingDocument {
  return {
    schema_version: 1,
    rev: 1,
    updated_at: NOW.toISOString(),
    settings: { ...DEFAULT_PRICING_SETTINGS },
    products: [],
    offers,
    outbox: [],
  };
}

describe('pricing offer gate (plan 296 Fase 3a)', () => {
  it('sin pricing.json (seed) permite publicar', () => {
    const { dir, repo } = makeRepo();
    try {
      const gate = evaluatePricingOfferGate(repo, NOW);
      expect(gate.ok).toBe(true);
      expect(gate.check).toEqual({
        name: 'pricing-offers',
        status: 'pass',
        message: 'Sin ofertas de precio vencidas sin revertir',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('permite ofertas futuras, abiertas sin vencimiento y revertidas', () => {
    const { dir, repo } = makeRepo(
      docWith([
        offer({ offer_id: 'future', expires_at: '2026-12-28T00:00:00.000Z' }),
        offer({ offer_id: 'open', expires_at: null }),
        offer({ offer_id: 'reverted', status: 'reverted', expires_at: '2026-12-26T00:00:00.000Z' }),
        offer({ offer_id: 'failed', status: 'failed', expires_at: '2026-12-26T00:00:00.000Z' }),
      ])
    );
    try {
      const gate = evaluatePricingOfferGate(repo, NOW);
      expect(gate.ok).toBe(true);
      expect(gate.errors).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('bloquea applied vencida por reloj y expired sin revertir con ids accionables', () => {
    const { dir, repo } = makeRepo(
      docWith([
        offer({ offer_id: 'offer-past', product_id: 'p1', expires_at: '2026-12-27T11:59:00.000Z' }),
        offer({ offer_id: 'offer-exp', product_id: 'p2', status: 'expired', expires_at: null }),
      ])
    );
    try {
      const gate = evaluatePricingOfferGate(repo, NOW);
      expect(gate.ok).toBe(false);
      expect(gate.code).toBe('PRICING_OFFERS_EXPIRED');
      expect(gate.check.status).toBe('fail');
      expect(gate.check.message).toContain('offer-past');
      expect(gate.check.message).toContain('offer-exp');
      expect(gate.offers).toEqual([
        { offer_id: 'offer-past', product_id: 'p1' },
        { offer_id: 'offer-exp', product_id: 'p2' },
      ]);
      expect(gate.errors.join(' ')).toContain('offer-past (producto p1)');
      expect(gate.errors.join(' ')).toContain('/pricing');
      expect(gate.errors.join(' ')).not.toMatch(/manual_cost|margin|costo/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('pricing.json corrupto falla cerrado con PRICING_UNREADABLE', () => {
    const { dir, repo } = makeRepo();
    try {
      writeFileSync(resolve(dir, PRICING_RELATIVE_PATH), '{corrupto');
      const gate = evaluatePricingOfferGate(repo, NOW);
      expect(gate.ok).toBe(false);
      expect(gate.code).toBe('PRICING_UNREADABLE');
      expect(gate.check).toEqual({
        name: 'pricing-offers',
        status: 'fail',
        message: 'No se pudo leer data/.pricing/pricing.json',
      });
      expect(gate.errors[0]).toContain('No se pudo leer el documento de precios');
      expect(gate.errors.join(' ')).not.toContain(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
