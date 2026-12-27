import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContentManagerClient } from '@web/api/client.ts';
import type { CommsDocument } from '@shared/schemas/comms.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

function stubJsonFetch() {
  const calls: Array<{ url: string; method: string }> = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    return new Response(JSON.stringify({ ok: true, items: [], categories: [], nav_groups: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return calls;
}

describe('ContentManagerClient facade delegation', () => {
  it('delegates product, category, nav-group, and subcategory endpoints', async () => {
    const calls = stubJsonFetch();
    const client = new ContentManagerClient('http://127.0.0.1:4321/');

    await client.getProducts({ page: 1, limit: 10, q: 'cafe', out_of_stock: false });
    await client.getProduct('p1');
    await client.createProduct({ name: 'Café', price: 1000 });
    await client.updateProduct('p1', 1, { price: 1200 });
    await client.deleteProduct('p1', 1);
    await client.batchUpdateProducts([{ id: 'p1', rev: 1, patch: { price: 900 } }]);
    await client.reorderProducts(['p1']);
    await client.bulkPreview('set_stock', true, ['p1']);
    await client.bulkApply('set_stock', true, ['p1']);

    await client.getCategories();
    await client.batchUpdateCategories([{ type: 'delete', category: { id: 'c1' } }], 1);
    await client.createCategory({ id: 'c1', key: 'C1', slug: 'c1' }, 1);
    await client.updateCategory('c1', { active: false }, 1);
    await client.deleteCategory('c1', 1, 'c2');
    await client.createNavGroup({ id: 'g1' }, 1);
    await client.updateNavGroup('g1', 1, { active: true });
    await client.deleteNavGroup('g1', 1);
    await client.createSubcategory(
      'c1',
      { id: 's1', title: 'S1', product_key: 'S1', slug: 's1' },
      1
    );
    await client.updateSubcategory('c1', 's1', { title: 'S2' }, 1);
    await client.deleteSubcategory('c1', 's1', 1);

    expect(calls.length).toBe(20);
    expect(calls[0].url).toContain('http://127.0.0.1:4321/api/v1/products');
  });

  it('delegates storefront, media, import/export, publication, comms, changes, and sync endpoints', async () => {
    const calls = stubJsonFetch();
    const client = new ContentManagerClient('http://127.0.0.1:4321');

    await client.getFeatured();
    await client.updateFeatured({
      featuredStaples: [],
      primaryCategories: [],
      secondaryCategories: [],
    });
    await client.getBundles();
    await client.updateBundles([]);

    await client.getMedia();
    const uploadRes = await client.uploadMedia({
      targetPath: 'assets/images/a.webp',
      content_type: 'image/webp',
      data: 'AAAA',
    });
    expect(uploadRes).toBeInstanceOf(Response);
    await client.createIntent({
      type: 'optimize',
      productId: 'p1',
      sourcePath: 'assets/images/a.webp',
    } as never);
    await client.runIntent('i1');
    await client.cancelIntent('i1');
    await client.applyIntent('i1');
    await client.discardIntent('i1');
    await client.batchIntents({ action: 'apply', ids: ['i1'] } as never);

    await client.importPreview({ products: [] });
    await client.importApply('prev-1', []);
    await client.exportJson();
    const csvRes = await client.exportCsv({ category: 'Despensa' });
    expect(csvRes).toBeInstanceOf(Response);

    await client.getGitStatus();
    await client.gitPull();
    await client.pushPendingGit();
    await client.previewPublication();
    await client.publish('msg', false);
    await client.getJob('j1');
    await client.listJobs();
    await client.cancelJob('j1');
    await client.triggerPreviewBuild();

    await client.getComms();
    await client.saveComms(
      { rev: 1, templates: [], drafts: [], history: [] } as unknown as CommsDocument,
      1
    );

    await client.getPricing();
    await client.getPricingAudit({ state: 'bajo_piso', limit: 10 });
    await client.getPricingCoverage();
    await client.getPricingProduct('p1');
    await client.getPricingSettings();
    await client.updatePricingSettings(1, { min_markup_percent: 25 });
    await client.mapPricingProduct(1, { product_id: 'p1', competitor_source: 'manual' });
    await client.recordPricingProduct(1, { product_id: 'p1', manual_cost: 300 });
    await client.unmapPricingProduct(1, 'p1');
    await client.importPricingCsv(1, 'product_id,manual_cost\np1,300\n', false);
    const pricingCsv = await client.exportPricingCsv();
    expect(pricingCsv).toBeInstanceOf(Response);
    await client.getPricingOffers();
    await client.applyPricingOffer(1, { product_id: 'p1', discount: 100 });
    await client.revertPricingOffer(1, 'offer-1');
    await client.reconcilePricingOffers(1);
    await client.getDiagnostics();
    await client.getHistory();
    await client.getChangeSets();
    await client.getChangeSet('cs1');
    await client.updateChangeSet('cs1', { status: 'validated' } as never);
    await client.applyChangeSet('cs1');
    await client.discardChangeSet('cs1');
    await client.undoChangeSet('cs1');
    await client.redoChangeSet('cs1');
    await client.revertHistory('p1', 1);
    await client.prunePreview();
    await client.pruneBackups(['b1']);
    await client.restoreBackup('b1');
    await client.getBackups({ page: 1, limit: 10 });
    await client.getSyncStatus();
    await client.getConflicts({ status: 'open' });
    await client.resolveConflict('cf1', { resolution: 'keep_local' } as never);
    await client.retryConflict('cf1');

    expect(calls.length).toBeGreaterThanOrEqual(40);
  });
});
