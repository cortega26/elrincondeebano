// @vitest-environment jsdom
// Plan 127 F1.1: shared harness for web component tests — a single mocked
// API client (configured per test through `mockApi`), router wrapper, and
// the global fetch stub the panels need.

import { render, screen, cleanup } from '@testing-library/react';
import { vi, beforeEach, afterEach, type Mock } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';

// Single mock instance for the whole suite — tests configure per-case via
// mockApi.<method>.mockResolvedValueOnce(...) before rendering.
const { mockApi } = vi.hoisted(() => {
  const mockApi: Record<string, Mock> = {
    getProducts: vi.fn(),
    getCategories: vi.fn(),
    getBundles: vi.fn(),
    getFeatured: vi.fn(),
    getMedia: vi.fn(),
    uploadMedia: vi.fn(),
    createIntent: vi.fn(),
    runIntent: vi.fn(),
    cancelIntent: vi.fn(),
    applyIntent: vi.fn(),
    discardIntent: vi.fn(),
    batchIntents: vi.fn(),
    getProduct: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    deleteProduct: vi.fn(),
    batchUpdateProducts: vi.fn(),
    bulkPreview: vi.fn(),
    bulkApply: vi.fn(),
    reorderProducts: vi.fn(),
    getGitStatus: vi.fn(),
    gitPull: vi.fn(),
    pushPendingGit: vi.fn(),
    updateBundles: vi.fn(),
    updateFeatured: vi.fn(),
    importPreview: vi.fn(),
    importApply: vi.fn(),
    exportJson: vi.fn(),
    exportCsv: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    reorderCategories: vi.fn(),
    batchUpdateCategories: vi.fn(),
    createNavGroup: vi.fn(),
    updateNavGroup: vi.fn(),
    deleteNavGroup: vi.fn(),
    createSubcategory: vi.fn(),
    updateSubcategory: vi.fn(),
    deleteSubcategory: vi.fn(),
    reorderSubcategories: vi.fn(),
    getDiagnostics: vi.fn(),
    getHistory: vi.fn(),
    revertHistory: vi.fn(),
    getChangeSets: vi.fn(),
    applyChangeSet: vi.fn(),
    discardChangeSet: vi.fn(),
    updateChangeSet: vi.fn(),
    undoChangeSet: vi.fn(),
    redoChangeSet: vi.fn(),
    getBackups: vi.fn(),
    prunePreview: vi.fn(),
    pruneBackups: vi.fn(),
    restoreBackup: vi.fn(),
    getSyncStatus: vi.fn(),
    getConflicts: vi.fn(),
    resolveConflict: vi.fn(),
    retryConflict: vi.fn(),
    previewPublication: vi.fn(),
    publish: vi.fn(),
    getJob: vi.fn(),
    listJobs: vi.fn(),
    cancelJob: vi.fn(),
    triggerPreviewBuild: vi.fn(),
    getComms: vi.fn(),
    saveComms: vi.fn(),
    getPricing: vi.fn(),
    getPricingAudit: vi.fn(),
    getPricingCoverage: vi.fn(),
    getPricingProduct: vi.fn(),
    getPricingSettings: vi.fn(),
    updatePricingSettings: vi.fn(),
    mapPricingProduct: vi.fn(),
    recordPricingProduct: vi.fn(),
    unmapPricingProduct: vi.fn(),
    importPricingCsv: vi.fn(),
    exportPricingCsv: vi.fn(),
    getPricingOffers: vi.fn(),
    applyPricingOffer: vi.fn(),
    revertPricingOffer: vi.fn(),
    reconcilePricingOffers: vi.fn(),
  };
  return { mockApi };
});

vi.mock('@web/api/client.ts', async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import('@web/api/client.ts');
  class MockContentManagerClient {
    getProducts = mockApi.getProducts;
    getCategories = mockApi.getCategories;
    getBundles = mockApi.getBundles;
    getFeatured = mockApi.getFeatured;
    getMedia = mockApi.getMedia;
    uploadMedia = mockApi.uploadMedia;
    createIntent = mockApi.createIntent;
    runIntent = mockApi.runIntent;
    cancelIntent = mockApi.cancelIntent;
    applyIntent = mockApi.applyIntent;
    discardIntent = mockApi.discardIntent;
    batchIntents = mockApi.batchIntents;
    getProduct = mockApi.getProduct;
    createProduct = mockApi.createProduct;
    updateProduct = mockApi.updateProduct;
    deleteProduct = mockApi.deleteProduct;
    batchUpdateProducts = mockApi.batchUpdateProducts;
    bulkPreview = mockApi.bulkPreview;
    bulkApply = mockApi.bulkApply;
    reorderProducts = mockApi.reorderProducts;
    getGitStatus = mockApi.getGitStatus;
    gitPull = mockApi.gitPull;
    pushPendingGit = mockApi.pushPendingGit;
    updateBundles = mockApi.updateBundles;
    updateFeatured = mockApi.updateFeatured;
    importPreview = mockApi.importPreview;
    importApply = mockApi.importApply;
    exportJson = mockApi.exportJson;
    exportCsv = mockApi.exportCsv;
    createCategory = mockApi.createCategory;
    updateCategory = mockApi.updateCategory;
    deleteCategory = mockApi.deleteCategory;
    reorderCategories = mockApi.reorderCategories;
    batchUpdateCategories = mockApi.batchUpdateCategories;
    createNavGroup = mockApi.createNavGroup;
    updateNavGroup = mockApi.updateNavGroup;
    deleteNavGroup = mockApi.deleteNavGroup;
    createSubcategory = mockApi.createSubcategory;
    updateSubcategory = mockApi.updateSubcategory;
    deleteSubcategory = mockApi.deleteSubcategory;
    reorderSubcategories = mockApi.reorderSubcategories;
    getDiagnostics = mockApi.getDiagnostics;
    getHistory = mockApi.getHistory;
    revertHistory = mockApi.revertHistory;
    getChangeSets = mockApi.getChangeSets;
    applyChangeSet = mockApi.applyChangeSet;
    discardChangeSet = mockApi.discardChangeSet;
    updateChangeSet = mockApi.updateChangeSet;
    undoChangeSet = mockApi.undoChangeSet;
    redoChangeSet = mockApi.redoChangeSet;
    getBackups = mockApi.getBackups;
    prunePreview = mockApi.prunePreview;
    pruneBackups = mockApi.pruneBackups;
    restoreBackup = mockApi.restoreBackup;
    getSyncStatus = mockApi.getSyncStatus;
    getConflicts = mockApi.getConflicts;
    resolveConflict = mockApi.resolveConflict;
    retryConflict = mockApi.retryConflict;
    previewPublication = mockApi.previewPublication;
    publish = mockApi.publish;
    getJob = mockApi.getJob;
    listJobs = mockApi.listJobs;
    cancelJob = mockApi.cancelJob;
    triggerPreviewBuild = mockApi.triggerPreviewBuild;
    getComms = mockApi.getComms;
    saveComms = mockApi.saveComms;
    getPricing = mockApi.getPricing;
    getPricingAudit = mockApi.getPricingAudit;
    getPricingCoverage = mockApi.getPricingCoverage;
    getPricingProduct = mockApi.getPricingProduct;
    getPricingSettings = mockApi.getPricingSettings;
    updatePricingSettings = mockApi.updatePricingSettings;
    mapPricingProduct = mockApi.mapPricingProduct;
    recordPricingProduct = mockApi.recordPricingProduct;
    unmapPricingProduct = mockApi.unmapPricingProduct;
    importPricingCsv = mockApi.importPricingCsv;
    exportPricingCsv = mockApi.exportPricingCsv;
    getPricingOffers = mockApi.getPricingOffers;
    applyPricingOffer = mockApi.applyPricingOffer;
    revertPricingOffer = mockApi.revertPricingOffer;
    reconcilePricingOffers = mockApi.reconcilePricingOffers;
  }
  return { ...actual, ContentManagerClient: MockContentManagerClient };
});

export const productA = {
  id: 'p1',
  sku: null,
  name: 'Producto A',
  description: '',
  price: 1000,
  discount: 0,
  stock: true,
  category: 'cat-a',
  order: 0,
  is_archived: false,
  image_path: '',
  image_avif_path: '',
  rev: 1,
  field_last_modified: {},
};

export function renderWithRouter(ui: ReactElement): ReturnType<typeof render> {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

export { screen, mockApi };

// The panels raw-fetch status/diagnostics endpoints; jsdom has no fetch.
beforeEach(() => {
  globalThis.fetch = vi.fn(
    async () =>
      new Response(JSON.stringify({ syncEnabled: false, status: 'idle', pending: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
  ) as unknown as typeof fetch;
});

export function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// vitest globals are off — RTL's auto-cleanup cannot register itself.
afterEach(() => {
  cleanup();
});
