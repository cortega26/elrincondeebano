import { afterEach, describe, expect, test } from 'vitest';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import {
  PricingRepository,
  PRICING_RELATIVE_PATH,
  PricingConflictError,
} from '../../src/server/repositories/pricingRepository.ts';
import { PricingService } from '../../src/server/services/pricingService.ts';
import { ProductRepository } from '../../src/server/repositories/productRepository.ts';
import { ProductService } from '../../src/domain/products/productService.ts';
import type { Repositories } from '../../src/server/repositories/types.ts';

const dirs: string[] = [];

function setupCatalog(): {
  dir: string;
  repos: Repositories;
  productService: ProductService;
  pricing: PricingRepository;
} {
  const dir = mkdtempSync(resolve(tmpdir(), 'pricing-service-'));
  dirs.push(dir);
  mkdirSync(resolve(dir, 'data'), { recursive: true });
  writeFileSync(
    resolve(dir, 'data', 'product_data.json'),
    JSON.stringify({
      version: 'test',
      last_updated: '2026-12-27T00:00:00.000Z',
      rev: 1,
      schema_version: 1,
      products: [
        {
          id: 'p1',
          name: 'Toalla Nova',
          description: '',
          price: 2000,
          discount: 100,
          stock: true,
          category: 'aseo',
          image_path: '',
          image_avif_path: '',
          order: 0,
          is_archived: false,
          rev: 1,
          field_last_modified: {},
        },
        {
          id: 'p2',
          name: 'Producto Archivado',
          description: '',
          price: 1000,
          discount: 0,
          stock: true,
          category: 'aseo',
          image_path: '',
          image_avif_path: '',
          order: 1,
          is_archived: true,
          rev: 1,
          field_last_modified: {},
        },
      ],
    })
  );
  const products = new ProductRepository({ repoRoot: dir });
  const repos = { products } as unknown as Repositories;
  const productService = new ProductService();
  productService.enable();
  const pricing = new PricingRepository(dir);
  return { dir, repos, productService, pricing };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('PricingRepository (plan 296 Fase 2)', () => {
  test('read sin archivo devuelve seed y save crea archivo 0600 con backups y rev', () => {
    const { dir, pricing } = setupCatalog();
    const seed = pricing.read();
    expect(seed.rev).toBe(0);
    expect(seed.settings.min_markup_percent).toBe(20);

    const first = pricing.save({ ...seed, products: [] }, 0);
    expect(first.rev).toBe(1);
    const file = resolve(dir, PRICING_RELATIVE_PATH);
    expect((statSync(file).mode & 0o777).toString(8)).toBe('600');

    const second = pricing.save({ ...first, products: [] }, 1);
    expect(second.rev).toBe(2);
    const backups = readdirSync(resolve(dir, 'data', '.pricing')).filter((name) =>
      name.startsWith('pricing.json.backup_')
    );
    expect(backups.length).toBeGreaterThanOrEqual(1);

    expect(() => pricing.save(second, 1)).toThrow(PricingConflictError);
  });

  test('re-endurece directorio, archivo y backup preexistentes con permisos laxos (plan 319)', () => {
    if (process.platform === 'win32') return;
    const { dir, pricing } = setupCatalog();
    const pricingDir = resolve(dir, 'data', '.pricing');
    const file = resolve(dir, PRICING_RELATIVE_PATH);
    mkdirSync(pricingDir, { recursive: true, mode: 0o755 });
    chmodSync(pricingDir, 0o755);
    writeFileSync(
      file,
      JSON.stringify({ ...pricing.read(), updated_at: new Date().toISOString() })
    );
    chmodSync(file, 0o644);

    pricing.save(pricing.read(), 0);

    expect((statSync(pricingDir).mode & 0o777).toString(8)).toBe('700');
    expect((statSync(file).mode & 0o777).toString(8)).toBe('600');
    const backups = readdirSync(pricingDir).filter((name) =>
      name.startsWith('pricing.json.backup_')
    );
    expect(backups).toHaveLength(1);
    expect((statSync(resolve(pricingDir, backups[0])).mode & 0o777).toString(8)).toBe('600');
  });
});

describe('PricingService (plan 296 Fase 2)', () => {
  test('mapea, registra costo manual, audita, cubre, detalla y desmapea', async () => {
    const { repos, productService, pricing } = setupCatalog();
    const fixedNow = new Date('2026-12-27T12:00:00.000Z');
    const service = new PricingService(pricing, repos, productService, () => fixedNow);

    const mapped = await service.mapProduct(0, {
      product_id: 'p1',
      competitor_name: 'Líder',
      competitor_regular_price: 1800,
      competitor_promo_price: 1500,
      promo_ends_at: '2027-01-10T00:00:00.000Z',
    });
    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;
    expect(mapped.doc.rev).toBe(1);
    expect(mapped.doc.products[0]).toMatchObject({
      product_id: 'p1',
      competitor_source: 'manual',
      competitor_regular_price: 1800,
      competitor_promo_price: 1500,
      competitor_updated_at: fixedNow.toISOString(),
    });

    const recorded = await service.recordProduct(mapped.doc.rev, {
      product_id: 'p1',
      cost_source: 'manual',
      manual_cost: 900,
      landed_cost: 1000,
      pack_quantity: 2,
      unit: 'pack',
      tax_included: true,
    });
    expect(recorded.ok).toBe(true);
    if (!recorded.ok) return;
    expect(recorded.doc.products[0]).toMatchObject({
      cost_source: 'manual',
      manual_cost: 900,
      landed_cost: 1000,
      pack_quantity: 2,
      unit: 'pack',
    });

    const audit = service.audit();
    expect(audit.rev).toBe(2);
    expect(audit.summary.total).toBe(1);
    expect(audit.summary.with_cost).toBe(1);
    expect(audit.summary.mapped).toBe(1);
    expect(audit.items[0]).toMatchObject({
      product_id: 'p1',
      effective_price: 1900,
      cost: 1000,
      floor: 1700,
      margin: 900,
      max_discount: 200,
    });
    expect(audit.items[0].state).toBe('riesgo_fin_promo');

    const coverage = service.coverage();
    expect(coverage.active_products).toBe(1);
    expect(coverage.total_catalog).toBe(2);
    expect(coverage.summary.mapped).toBe(1);
    expect(coverage.by_category).toHaveLength(1);
    expect(coverage.by_category[0]).toMatchObject({
      category: 'aseo',
      summary: { total: 1, with_cost: 1, mapped: 1 },
    });

    const detail = service.productDetail('p1');
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.pricing?.manual_cost).toBe(900);
      expect(detail.evaluation.product_id).toBe('p1');
    }
    expect(service.productDetail('missing')).toMatchObject({ ok: false, statusCode: 404 });

    const unmapped = await service.unmapProduct(recorded.doc.rev, 'p1');
    expect(unmapped.ok).toBe(true);
    if (unmapped.ok) {
      expect(unmapped.doc.products[0]).toMatchObject({
        competitor_source: 'none',
        competitor_regular_price: null,
        manual_cost: 900,
      });
    }
  });

  test('rechaza producto inexistente, rev vieja, settings inválidos e import CSV con producto desconocido', async () => {
    const { repos, productService, pricing } = setupCatalog();
    const service = new PricingService(pricing, repos, productService);

    expect(await service.recordProduct(0, { product_id: 'nope', manual_cost: 1 })).toMatchObject({
      ok: false,
      statusCode: 404,
    });
    expect(await service.updateSettings(0, { min_markup_percent: -1 })).toMatchObject({
      ok: false,
      statusCode: 422,
    });
    const settings = await service.updateSettings(0, {
      min_markup_percent: 25,
      stale_after_days: 14,
    });
    expect(settings.ok).toBe(true);
    if (!settings.ok) return;
    expect(settings.doc.settings).toMatchObject({
      min_markup_percent: 25,
      fixed_fee_clp: 500,
      stale_after_days: 14,
    });
    expect(await service.recordProduct(0, { product_id: 'p1', manual_cost: 900 })).toMatchObject({
      ok: false,
      statusCode: 409,
      code: 'REV_CONFLICT',
    });
    expect(
      await service.importCsv(settings.doc.rev, 'product_id,manual_cost\nnope,100\n')
    ).toMatchObject({ ok: false, statusCode: 422, code: 'UNKNOWN_PRODUCTS' });
  });

  test('import/export CSV upsert y replace', async () => {
    const { repos, productService, pricing } = setupCatalog();
    const service = new PricingService(pricing, repos, productService);
    const csv =
      'product_id,manual_cost,landed_cost,cost_source,pack_quantity,unit\np1,800,900,manual,3,caja\n';
    const imported = await service.importCsv(0, csv);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.imported).toBe(1);
    expect(imported.doc.products).toHaveLength(1);
    expect(imported.doc.products[0]).toMatchObject({
      product_id: 'p1',
      manual_cost: 800,
      landed_cost: 900,
      pack_quantity: 3,
      unit: 'caja',
    });
    const replaced = await service.importCsv(
      imported.doc.rev,
      'product_id,manual_cost\np1,700\n',
      true
    );
    expect(replaced.ok).toBe(true);
    if (replaced.ok) {
      expect(replaced.doc.products).toHaveLength(1);
      expect(replaced.doc.products[0].manual_cost).toBe(700);
      expect(replaced.doc.products[0].landed_cost).toBeNull();
    }
  });

  test('oferta aplicada y revertida deja catálogo y pricing consistentes con outbox', async () => {
    const { dir, repos, productService, pricing } = setupCatalog();
    const service = new PricingService(pricing, repos, productService);
    const base = service.read();

    const applied = await service.applyOffer(base.rev, {
      product_id: 'p1',
      discount: 500,
      expires_at: '2027-01-10T00:00:00.000Z',
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.offer).toMatchObject({
      status: 'applied',
      discount: 500,
      previous_discount: 100,
      catalog_rev_at_apply: 2,
    });
    expect(applied.doc.outbox.at(-1)).toMatchObject({ action: 'apply_offer', status: 'done' });
    const catalogAfter = JSON.parse(readFileSync(resolve(dir, 'data/product_data.json'), 'utf8'));
    expect(catalogAfter.products[0].discount).toBe(500);
    expect(catalogAfter.products[0].field_last_modified.discount.by).toBe('pricing');

    const conflict = await service.applyOffer(applied.doc.rev, {
      product_id: 'p1',
      discount: 2500,
    });
    expect(conflict).toMatchObject({ ok: false, statusCode: 422 });

    const reverted = await service.revertOffer(applied.doc.rev, applied.offer.offer_id);
    expect(reverted.ok).toBe(true);
    if (!reverted.ok) return;
    expect(reverted.offer).toMatchObject({ status: 'reverted', discount: 500 });
    expect(reverted.doc.outbox.at(-1)).toMatchObject({ action: 'revert_offer', status: 'done' });
    const catalogReverted = JSON.parse(
      readFileSync(resolve(dir, 'data/product_data.json'), 'utf8')
    );
    expect(catalogReverted.products[0].discount).toBe(100);
  });

  test('fallo de edición marca oferta y outbox como failed sin tocar catálogo', async () => {
    const { repos, productService, pricing } = setupCatalog();
    const service = new PricingService(pricing, repos, productService);
    productService.disable();
    const applied = await service.applyOffer(service.read().rev, {
      product_id: 'p1',
      discount: 500,
    });
    expect(applied).toMatchObject({ ok: false, statusCode: 403, code: 'OFFER_FAILED' });
    if (applied.ok) return;
    expect(applied.doc?.offers[0]).toMatchObject({ status: 'failed' });
    expect(applied.doc?.outbox[0]).toMatchObject({ status: 'failed', attempts: 1 });
    expect(repos.products.loadCatalog().products[0].discount).toBe(100);
  });

  test('reconcileOffers marca expired una oferta aplicada vencida y permite revertirla', async () => {
    const { repos, productService, pricing } = setupCatalog();
    let now = new Date('2026-12-27T12:00:00.000Z');
    const service = new PricingService(pricing, repos, productService, () => now);
    const applied = await service.applyOffer(service.read().rev, {
      product_id: 'p1',
      discount: 500,
      expires_at: '2026-12-28T00:00:00.000Z',
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    now = new Date('2026-12-29T00:00:00.000Z');
    const reconciled = await service.reconcileOffers(applied.doc.rev);
    expect(reconciled.ok).toBe(true);
    if (!reconciled.ok) return;
    expect(reconciled.doc.offers[0].status).toBe('expired');
    const reverted = await service.revertOffer(reconciled.doc.rev, applied.offer.offer_id);
    expect(reverted.ok).toBe(true);
  });

  test('resuelve SKU al id canónico en map/import/unmap y rechaza oferta con expires_at pasada', async () => {
    const { dir, repos, productService, pricing } = setupCatalog();
    const now = new Date('2026-12-27T12:00:00.000Z');
    const service = new PricingService(pricing, repos, productService, () => now);
    const catalogPath = resolve(dir, 'data', 'product_data.json');
    const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
    catalog.products[0].sku = 'SKU-1';
    writeFileSync(catalogPath, JSON.stringify(catalog));

    const mapped = await service.mapProduct(0, {
      product_id: 'SKU-1',
      competitor_source: 'manual',
      competitor_regular_price: 1500,
    });
    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;
    expect(mapped.product?.product_id).toBe('p1');
    expect(mapped.doc.products[0].product_id).toBe('p1');

    const imported = await service.importCsv(
      mapped.doc.rev,
      'product_id,manual_cost\nSKU-1,700\n',
      true
    );
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.doc.products[0]).toMatchObject({ product_id: 'p1', manual_cost: 700 });
    expect(imported.doc.products[0].competitor_updated_at).toBeNull();

    const mappedAgain = await service.mapProduct(imported.doc.rev, {
      product_id: 'SKU-1',
      competitor_source: 'manual',
      competitor_regular_price: 1500,
    });
    expect(mappedAgain.ok).toBe(true);
    if (!mappedAgain.ok) return;
    expect(mappedAgain.doc.products[0].competitor_updated_at).toBe(now.toISOString());

    const expired = await service.applyOffer(mappedAgain.doc.rev, {
      product_id: 'p1',
      discount: 100,
      expires_at: '2026-12-26T00:00:00.000Z',
    });
    expect(expired).toMatchObject({ ok: false, statusCode: 422, code: 'VALIDATION_ERROR' });

    const unmapped = await service.unmapProduct(mappedAgain.doc.rev, 'SKU-1');
    expect(unmapped.ok).toBe(true);
    if (!unmapped.ok) return;
    expect(unmapped.product).toMatchObject({
      product_id: 'p1',
      competitor_source: 'none',
      manual_cost: 700,
    });
  });
});
