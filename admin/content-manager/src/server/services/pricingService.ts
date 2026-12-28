// Plan 296 Fase 2: servicio del dominio privado de precios. Único escritor de
// data/.pricing/pricing.json (lock + rev optimista) y coordinador de la saga
// catálogo↔pricing mediante ofertas + outbox persistido antes de escribir el
// catálogo. El worker de scraping (Fase 3) enviará snapshots por la API.
import { randomUUID } from 'node:crypto';
import {
  PRICING_MUTABLE_FIELDS,
  pricingProductSchema,
  pricingSettingsSchema,
  type PricingDocument,
  type PricingOffer,
  type PricingOutboxEntry,
  type PricingProduct,
  type PricingSettings,
  type PricingSettingsInput,
} from '../../shared/schemas/pricing.ts';
import {
  evaluateProductPricing,
  productIdOf,
  summarizePricingByCategory,
  summarizePricingEvaluations,
  type PricingCategorySummary,
  type PricingEvaluation,
  type PricingState,
  type PricingSummary,
} from '../../shared/pricing-math.ts';
import { parsePricingCsv } from '../../shared/pricing-csv.ts';
import { MutationLock } from './mutationLock.ts';
import { PricingConflictError, type PricingRepository } from '../repositories/pricingRepository.ts';
import type { Repositories } from '../repositories/types.ts';
import type { ProductService } from '../../domain/products/productService.ts';

export interface PricingFailure {
  ok: false;
  statusCode: number;
  code: string;
  message: string;
  doc?: PricingDocument;
}

export interface PricingProductPatch {
  product_id: string;
  [key: string]: unknown;
}

export interface PricingAuditOptions {
  state?: PricingState;
  category?: string;
  limit?: number;
  includeArchived?: boolean;
}

export interface PricingAuditResult {
  rev: number;
  generated_at: string;
  settings: PricingSettings;
  summary: PricingSummary;
  items: PricingEvaluation[];
  total_filtered: number;
}

export interface PricingOfferApplyInput {
  product_id: string;
  discount: number;
  expires_at?: string | null;
}

interface Ok<T> {
  ok: true;
  doc: T;
}

const WRITE_FAILED_MESSAGE = 'No se pudo escribir el documento de precios';

function failure(
  statusCode: number,
  code: string,
  message: string,
  doc?: PricingDocument
): PricingFailure {
  return { ok: false, statusCode, code, message, ...(doc ? { doc } : {}) };
}

function cleanPatch(patch: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const field of PRICING_MUTABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(patch, field) && patch[field] !== undefined) {
      output[field] = patch[field];
    }
  }
  return output;
}

const COMPETITOR_TOUCH_FIELDS = new Set([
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
]);

function markExpiredOffers(doc: PricingDocument, now: Date): void {
  const nowIso = now.toISOString();
  for (const offer of doc.offers) {
    if (
      offer.status === 'applied' &&
      offer.expires_at &&
      Date.parse(offer.expires_at) <= now.getTime()
    ) {
      offer.status = 'expired';
      offer.updated_at = nowIso;
    }
  }
}

export class PricingService {
  private readonly lock = new MutationLock();
  private readonly pricing: PricingRepository;
  private readonly repos: Repositories;
  private readonly productService: ProductService;
  private readonly clock: () => Date;

  constructor(
    pricing: PricingRepository,
    repos: Repositories,
    productService: ProductService,
    clock: () => Date = () => new Date()
  ) {
    this.pricing = pricing;
    this.repos = repos;
    this.productService = productService;
    this.clock = clock;
  }

  read(): PricingDocument {
    return this.pricing.read();
  }

  private findCatalogProduct(id: string) {
    const catalog = this.repos.products.loadCatalog();
    return catalog.products.find((product) => product.id === id || product.sku === id) ?? null;
  }

  private findEntryIndex(doc: PricingDocument, productId: string): number {
    const product = this.findCatalogProduct(productId);
    const canonical = product ? productIdOf(product) : productId;
    return doc.products.findIndex(
      (item) => item.product_id === canonical || item.product_id === productId
    );
  }

  private withEntry(
    result: Ok<PricingDocument> | PricingFailure,
    productId: string
  ): (Ok<PricingDocument> & { product: PricingProduct | null }) | PricingFailure {
    if (!result.ok) return result;
    const product = this.findCatalogProduct(productId);
    const canonical = product ? productIdOf(product) : productId;
    const entry = result.doc.products.find((item) => item.product_id === canonical) ?? null;
    return { ...result, product: entry };
  }

  private async mutate(
    expectedRev: number,
    mutate: (doc: PricingDocument) => PricingFailure | void
  ): Promise<Ok<PricingDocument> | PricingFailure> {
    const release = await this.lock.acquire();
    try {
      const current = this.pricing.read();
      if (current.rev !== expectedRev) {
        return failure(
          409,
          'REV_CONFLICT',
          `La revisión de pricing cambió (actual: ${current.rev})`,
          current
        );
      }
      const candidate = structuredClone(current);
      const rejected = mutate(candidate);
      if (rejected) return rejected;
      markExpiredOffers(candidate, this.clock());
      try {
        return { ok: true, doc: this.pricing.save(candidate, expectedRev) };
      } catch (err) {
        if (err instanceof PricingConflictError) {
          return failure(409, 'REV_CONFLICT', err.message);
        }
        return failure(500, 'PRICING_WRITE_FAILED', WRITE_FAILED_MESSAGE);
      }
    } finally {
      release();
    }
  }

  private upsertProductIn(
    doc: PricingDocument,
    patch: Record<string, unknown>,
    now: Date
  ): PricingFailure | void {
    const rawProductId = String(patch.product_id ?? '').trim();
    if (!rawProductId) return failure(422, 'VALIDATION_ERROR', 'product_id es obligatorio');
    const product = this.findCatalogProduct(rawProductId);
    if (!product) {
      return failure(404, 'NOT_FOUND', `Producto "${rawProductId}" no existe en el catálogo`);
    }
    // Un SKU o id alterno se persiste con la identidad canónica del catálogo
    // (`id ?? sku ?? name`) para que auditoría/detalle siempre lo encuentren.
    const productId = productIdOf(product);
    const cleaned = cleanPatch(patch);
    const competitorTouched = Object.keys(cleaned).some((key) => COMPETITOR_TOUCH_FIELDS.has(key));
    if (competitorTouched && !('competitor_updated_at' in cleaned)) {
      cleaned.competitor_updated_at =
        cleaned.competitor_source === 'none' ? null : now.toISOString();
    }
    const index = doc.products.findIndex((item) => item.product_id === productId);
    const base = index >= 0 ? doc.products[index] : { product_id: productId };
    const parsed = pricingProductSchema.safeParse({ ...base, ...cleaned, product_id: productId });
    if (!parsed.success) {
      return failure(
        422,
        'VALIDATION_ERROR',
        parsed.error.issues.map((issue) => issue.message).join('; ')
      );
    }
    if (index >= 0) doc.products[index] = parsed.data;
    else doc.products.push(parsed.data);
  }

  async mapProduct(
    expectedRev: number,
    patch: PricingProductPatch
  ): Promise<(Ok<PricingDocument> & { product: PricingProduct | null }) | PricingFailure> {
    const competitorSource =
      patch.competitor_source === undefined ? 'manual' : patch.competitor_source;
    const result = await this.mutate(expectedRev, (doc) =>
      this.upsertProductIn(doc, { ...patch, competitor_source: competitorSource }, this.clock())
    );
    return this.withEntry(result, patch.product_id);
  }

  async recordProduct(
    expectedRev: number,
    patch: PricingProductPatch
  ): Promise<(Ok<PricingDocument> & { product: PricingProduct | null }) | PricingFailure> {
    const result = await this.mutate(expectedRev, (doc) =>
      this.upsertProductIn(doc, patch, this.clock())
    );
    return this.withEntry(result, patch.product_id);
  }

  async unmapProduct(
    expectedRev: number,
    productId: string
  ): Promise<(Ok<PricingDocument> & { product: PricingProduct | null }) | PricingFailure> {
    const result = await this.mutate(expectedRev, (doc) => {
      const index = this.findEntryIndex(doc, productId);
      if (index < 0)
        return failure(404, 'NOT_FOUND', `Producto "${productId}" sin entrada de pricing`);
      const item = doc.products[index];
      const cleared: PricingProduct = {
        ...item,
        competitor_source: 'none',
        competitor_name: null,
        competitor_ean: null,
        competitor_sku: null,
        competitor_url: null,
        competitor_regular_price: null,
        competitor_promo_price: null,
        promo_type: 'none',
        promo_limit_qty: null,
        promo_ends_at: null,
        competitor_updated_at: null,
      };
      const hasManualCost = cleared.manual_cost !== null || cleared.landed_cost !== null;
      if (!hasManualCost) doc.products.splice(index, 1);
      else doc.products[index] = pricingProductSchema.parse(cleared);
    });
    return this.withEntry(result, productId);
  }

  async updateSettings(
    expectedRev: number,
    patch: PricingSettingsInput
  ): Promise<Ok<PricingDocument> | PricingFailure> {
    return this.mutate(expectedRev, (doc) => {
      const defined = Object.fromEntries(
        Object.entries(patch).filter(([, value]) => value !== undefined)
      );
      const parsed = pricingSettingsSchema.safeParse({ ...doc.settings, ...defined });
      if (!parsed.success) {
        return failure(
          422,
          'VALIDATION_ERROR',
          parsed.error.issues.map((issue) => issue.message).join('; ')
        );
      }
      doc.settings = parsed.data;
    });
  }

  async importCsv(
    expectedRev: number,
    csv: string,
    replace = false
  ): Promise<(Ok<PricingDocument> & { imported: number }) | PricingFailure> {
    const parsed = parsePricingCsv(csv);
    if (!parsed.ok) {
      return failure(422, 'VALIDATION_ERROR', parsed.errors.slice(0, 20).join('; '));
    }
    const catalog = this.repos.products.loadCatalog();
    const byCatalogKey = new Map<string, string>();
    for (const product of catalog.products) {
      const canonical = productIdOf(product);
      if (product.id) byCatalogKey.set(product.id, canonical);
      if (product.sku) byCatalogKey.set(product.sku, canonical);
    }
    const unknown: string[] = [];
    const duplicates: string[] = [];
    const seen = new Set<string>();
    const nowIso = this.clock().toISOString();
    const items: PricingProduct[] = [];
    for (const item of parsed.items) {
      const canonical = byCatalogKey.get(item.product_id);
      if (!canonical) {
        unknown.push(item.product_id);
        continue;
      }
      if (seen.has(canonical)) {
        duplicates.push(item.product_id);
        continue;
      }
      seen.add(canonical);
      items.push({
        ...item,
        product_id: canonical,
        competitor_updated_at:
          item.competitor_updated_at ?? (item.competitor_source !== 'none' ? nowIso : null),
      });
    }
    if (unknown.length > 0) {
      return failure(
        422,
        'UNKNOWN_PRODUCTS',
        `product_id fuera del catálogo: ${unknown.slice(0, 10).join(', ')}`
      );
    }
    if (duplicates.length > 0) {
      return failure(
        422,
        'VALIDATION_ERROR',
        `product_id duplicado en CSV (mismo producto por id/SKU): ${duplicates.slice(0, 10).join(', ')}`
      );
    }
    const result = await this.mutate(expectedRev, (doc) => {
      if (replace) {
        doc.products = items;
      } else {
        const byId = new Map(doc.products.map((item) => [item.product_id, item]));
        for (const item of items) byId.set(item.product_id, item);
        doc.products = [...byId.values()];
      }
    });
    return result.ok ? { ...result, imported: items.length } : result;
  }

  audit(options: PricingAuditOptions = {}): PricingAuditResult {
    const doc = this.pricing.read();
    const catalog = this.repos.products.loadCatalog();
    const source = options.includeArchived
      ? catalog.products
      : catalog.products.filter((product) => !product.is_archived);
    const byId = new Map(doc.products.map((item) => [item.product_id, item]));
    const now = this.clock();
    const evaluations = source.map((product) =>
      evaluateProductPricing(product, byId.get(productIdOf(product)), doc.settings, now, doc.offers)
    );
    const summary = summarizePricingEvaluations(evaluations);
    const filtered = evaluations.filter(
      (evaluation) =>
        (!options.state || evaluation.state === options.state) &&
        (!options.category || evaluation.category === options.category)
    );
    const items = options.limit ? filtered.slice(0, options.limit) : filtered;
    return {
      rev: doc.rev,
      generated_at: now.toISOString(),
      settings: doc.settings,
      summary,
      items,
      total_filtered: filtered.length,
    };
  }

  coverage(): {
    rev: number;
    generated_at: string;
    summary: PricingSummary;
    by_category: PricingCategorySummary[];
    active_products: number;
    total_catalog: number;
  } {
    const doc = this.pricing.read();
    const catalog = this.repos.products.loadCatalog();
    const active = catalog.products.filter((product) => !product.is_archived);
    const byId = new Map(doc.products.map((item) => [item.product_id, item]));
    const now = this.clock();
    const evaluations = active.map((product) =>
      evaluateProductPricing(product, byId.get(productIdOf(product)), doc.settings, now, doc.offers)
    );
    return {
      rev: doc.rev,
      generated_at: now.toISOString(),
      summary: summarizePricingEvaluations(evaluations),
      by_category: summarizePricingByCategory(evaluations),
      active_products: active.length,
      total_catalog: catalog.products.length,
    };
  }

  productDetail(productId: string):
    | {
        ok: true;
        rev: number;
        product: Record<string, unknown>;
        pricing: PricingProduct | null;
        evaluation: PricingEvaluation;
        offers: PricingOffer[];
      }
    | PricingFailure {
    const doc = this.pricing.read();
    const catalog = this.repos.products.loadCatalog();
    const product = catalog.products.find(
      (entry) => entry.id === productId || entry.sku === productId
    );
    if (!product) return failure(404, 'NOT_FOUND', `Producto "${productId}" no encontrado`);
    const item = doc.products.find((entry) => entry.product_id === productIdOf(product)) ?? null;
    const now = this.clock();
    return {
      ok: true,
      rev: doc.rev,
      product: {
        id: product.id ?? null,
        sku: product.sku ?? null,
        name: product.name,
        category: product.category,
        price: product.price,
        discount: product.discount,
        stock: product.stock,
        is_archived: product.is_archived,
      },
      pricing: item,
      evaluation: evaluateProductPricing(product, item, doc.settings, now, doc.offers),
      offers: doc.offers.filter((offer) => offer.product_id === productIdOf(product)),
    };
  }

  getOffers(): { rev: number; offers: PricingOffer[]; outbox: PricingOutboxEntry[] } {
    const doc = this.pricing.read();
    return { rev: doc.rev, offers: doc.offers, outbox: doc.outbox };
  }

  async reconcileOffers(expectedRev: number): Promise<Ok<PricingDocument> | PricingFailure> {
    return this.mutate(expectedRev, () => undefined);
  }

  private async finishOfferFailure(
    pending: PricingDocument,
    offerId: string,
    outboxId: string,
    statusCode: number,
    code: string,
    message: string
  ): Promise<PricingFailure> {
    const nowIso = this.clock().toISOString();
    const failed = structuredClone(pending);
    const offer = failed.offers.find((entry) => entry.offer_id === offerId);
    if (offer) {
      offer.status = 'failed';
      offer.error = message;
      offer.updated_at = nowIso;
    }
    const outbox = failed.outbox.find((entry) => entry.id === outboxId);
    if (outbox) {
      outbox.status = 'failed';
      outbox.attempts += 1;
      outbox.error = message;
      outbox.updated_at = nowIso;
    }
    let doc: PricingDocument | undefined;
    try {
      doc = this.pricing.save(failed, pending.rev);
    } catch {
      /* la intención fallida ya quedó persistida en el outbox */
    }
    return failure(statusCode, code, message, doc);
  }

  async applyOffer(
    expectedRev: number,
    input: PricingOfferApplyInput
  ): Promise<(Ok<PricingDocument> & { offer: PricingOffer }) | PricingFailure> {
    const release = await this.lock.acquire();
    try {
      const current = this.pricing.read();
      if (current.rev !== expectedRev) {
        return failure(
          409,
          'REV_CONFLICT',
          `La revisión de pricing cambió (actual: ${current.rev})`,
          current
        );
      }
      const catalog = this.repos.products.loadCatalog();
      const product = catalog.products.find(
        (entry) => entry.id === input.product_id || entry.sku === input.product_id
      );
      if (!product) {
        return failure(404, 'NOT_FOUND', `Producto "${input.product_id}" no encontrado`);
      }
      if (
        !Number.isInteger(input.discount) ||
        input.discount < 0 ||
        input.discount > product.price
      ) {
        return failure(
          422,
          'VALIDATION_ERROR',
          `Descuento inválido (${input.discount}); debe ser un entero entre 0 y ${product.price}`
        );
      }
      const now = this.clock();
      if (input.expires_at !== undefined && input.expires_at !== null) {
        const expiresMs = Date.parse(input.expires_at);
        if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) {
          return failure(
            422,
            'VALIDATION_ERROR',
            'expires_at debe ser una fecha ISO futura de la oferta'
          );
        }
      }
      const nowIso = now.toISOString();
      const offerId = `offer-${now.getTime()}-${randomUUID().slice(0, 8)}`;
      const outboxId = `outbox-${now.getTime()}-${randomUUID().slice(0, 8)}`;
      const offer: PricingOffer = {
        offer_id: offerId,
        product_id: productIdOf(product),
        status: 'pending',
        discount: input.discount,
        previous_discount: product.discount,
        catalog_rev_at_apply: null,
        created_at: nowIso,
        updated_at: nowIso,
        applied_at: null,
        expires_at: input.expires_at ?? null,
        reverted_at: null,
        error: null,
      };
      const outbox: PricingOutboxEntry = {
        id: outboxId,
        offer_id: offerId,
        action: 'apply_offer',
        status: 'pending',
        attempts: 0,
        created_at: nowIso,
        updated_at: nowIso,
        error: null,
      };
      const pendingDoc = structuredClone(current);
      markExpiredOffers(pendingDoc, now);
      pendingDoc.offers.push(offer);
      pendingDoc.outbox.push(outbox);
      let pending: PricingDocument;
      try {
        pending = this.pricing.save(pendingDoc, expectedRev);
      } catch (err) {
        if (err instanceof PricingConflictError) return failure(409, 'REV_CONFLICT', err.message);
        return failure(500, 'PRICING_WRITE_FAILED', WRITE_FAILED_MESSAGE);
      }

      const baseRev = catalog.rev;
      const edit = this.productService.edit(
        catalog,
        {
          entityId: product.id ?? input.product_id,
          baseRevision: product.rev,
          changes: { discount: input.discount },
        },
        'pricing'
      );
      if (!edit.ok) {
        return this.finishOfferFailure(
          pending,
          offerId,
          outboxId,
          edit.statusCode,
          'OFFER_FAILED',
          edit.error ?? 'No se pudo editar el producto'
        );
      }
      const write = await this.repos.products.writeCatalog(catalog, `pricing-${outboxId}`, baseRev);
      if (!write.ok) {
        return this.finishOfferFailure(
          pending,
          offerId,
          outboxId,
          write.statusCode,
          'OFFER_FAILED',
          write.error ?? 'No se pudo escribir el catálogo'
        );
      }

      const applied = structuredClone(pending);
      const appliedOffer = applied.offers.find((entry) => entry.offer_id === offerId)!;
      appliedOffer.status = 'applied';
      appliedOffer.catalog_rev_at_apply = catalog.rev;
      appliedOffer.applied_at = nowIso;
      appliedOffer.updated_at = nowIso;
      const doneOutbox = applied.outbox.find((entry) => entry.id === outboxId)!;
      doneOutbox.status = 'done';
      doneOutbox.attempts += 1;
      doneOutbox.updated_at = nowIso;
      const saved = this.pricing.save(applied, pending.rev);
      return {
        ok: true,
        doc: saved,
        offer: saved.offers.find((entry) => entry.offer_id === offerId)!,
      };
    } finally {
      release();
    }
  }

  async revertOffer(
    expectedRev: number,
    offerId: string
  ): Promise<(Ok<PricingDocument> & { offer: PricingOffer }) | PricingFailure> {
    const release = await this.lock.acquire();
    try {
      const current = this.pricing.read();
      if (current.rev !== expectedRev) {
        return failure(
          409,
          'REV_CONFLICT',
          `La revisión de pricing cambió (actual: ${current.rev})`,
          current
        );
      }
      const offer = current.offers.find((entry) => entry.offer_id === offerId);
      if (!offer) return failure(404, 'NOT_FOUND', `Oferta "${offerId}" no encontrada`);
      if (offer.status !== 'applied' && offer.status !== 'expired') {
        return failure(
          409,
          'OFFER_STATE',
          `Solo una oferta aplicada/expirada puede revertirse (estado: ${offer.status})`
        );
      }
      const catalog = this.repos.products.loadCatalog();
      const product = catalog.products.find((entry) => productIdOf(entry) === offer.product_id);
      if (!product)
        return failure(404, 'NOT_FOUND', `Producto "${offer.product_id}" no encontrado`);
      if (product.discount !== offer.discount) {
        return failure(
          409,
          'OFFER_CONFLICT',
          `El descuento actual (${product.discount}) no coincide con la oferta (${offer.discount}); revierte manualmente.`
        );
      }
      const now = this.clock();
      const nowIso = now.toISOString();
      const outboxId = `outbox-${now.getTime()}-${randomUUID().slice(0, 8)}`;
      const outbox: PricingOutboxEntry = {
        id: outboxId,
        offer_id: offerId,
        action: 'revert_offer',
        status: 'pending',
        attempts: 0,
        created_at: nowIso,
        updated_at: nowIso,
        error: null,
      };
      const pendingDoc = structuredClone(current);
      markExpiredOffers(pendingDoc, now);
      pendingDoc.outbox.push(outbox);
      let pending: PricingDocument;
      try {
        pending = this.pricing.save(pendingDoc, expectedRev);
      } catch (err) {
        if (err instanceof PricingConflictError) return failure(409, 'REV_CONFLICT', err.message);
        return failure(500, 'PRICING_WRITE_FAILED', WRITE_FAILED_MESSAGE);
      }
      const baseRev = catalog.rev;
      const edit = this.productService.edit(
        catalog,
        {
          entityId: product.id ?? offer.product_id,
          baseRevision: product.rev,
          changes: { discount: offer.previous_discount },
        },
        'pricing'
      );
      if (!edit.ok) {
        return this.finishOfferFailure(
          pending,
          offerId,
          outboxId,
          edit.statusCode,
          'REVERT_FAILED',
          edit.error ?? 'No se pudo revertir el descuento'
        );
      }
      const write = await this.repos.products.writeCatalog(
        catalog,
        `pricing-revert-${outboxId}`,
        baseRev
      );
      if (!write.ok) {
        return this.finishOfferFailure(
          pending,
          offerId,
          outboxId,
          write.statusCode,
          'REVERT_FAILED',
          write.error ?? 'No se pudo escribir el catálogo'
        );
      }
      const reverted = structuredClone(pending);
      const revertedOffer = reverted.offers.find((entry) => entry.offer_id === offerId)!;
      revertedOffer.status = 'reverted';
      revertedOffer.reverted_at = nowIso;
      revertedOffer.updated_at = nowIso;
      const doneOutbox = reverted.outbox.find((entry) => entry.id === outboxId)!;
      doneOutbox.status = 'done';
      doneOutbox.attempts += 1;
      doneOutbox.updated_at = nowIso;
      const saved = this.pricing.save(reverted, pending.rev);
      return {
        ok: true,
        doc: saved,
        offer: saved.offers.find((entry) => entry.offer_id === offerId)!,
      };
    } finally {
      release();
    }
  }
}
