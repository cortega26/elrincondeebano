import { describe, expect, it } from 'vitest';
import {
  catalogMeta,
  getActiveCategories,
  getCartPriceIndex,
  getCategoryByKey,
  getCategoryBySlug,
  getCategoryDescription,
  getCategoryKeys,
  getCategoryLabel,
  getCategoryRouteParams,
  getCategorySlug,
  getHomeFeaturedDeals,
  getHomeFeaturedStaples,
  getHomePrimaryCategories,
  getHomeQuickPicks,
  getHomeSecondaryCategories,
  getLegacyCategoryPath,
  getModernCategoryPath,
  getNavigationGroups,
  getProductByReference,
  getProductBySku,
  getProductCardImageSource,
  getProductDetailImageSource,
  getProducts,
  getProductsByCategory,
  getProductsByReferences,
  getProductsWithSku,
  getProductSku,
  getResponsiveImageSource,
  getSearchableProductsWithSku,
  getStorefrontBundles,
  getStorefrontCompanionRules,
  getStorefrontExperience,
  getStorefrontStatusItems,
  getStorefrontTrustItems,
  isSearchExcludedCategory,
  PRODUCT_CARD_IMAGE_SIZES,
  PRODUCT_DETAIL_IMAGE_SIZES,
  resolveCategoryParamToKey,
  resolveImageUrl,
  toStructuredDataProduct,
} from '../astro-poc/src/lib/catalog';

describe('catalog image & URL helpers', () => {
  it('resolves empty, relative, encoded, and absolute image URLs', () => {
    expect(resolveImageUrl('')).toBe('/assets/images/web/placeholder.svg');
    expect(resolveImageUrl(null)).toBe('/assets/images/web/placeholder.svg');
    expect(resolveImageUrl('/assets/images/web/logo.webp')).toBe('/assets/images/web/logo.webp');
    expect(resolveImageUrl('assets/images/café con leche.webp')).toBe(
      '/assets/images/caf%C3%A9%20con%20leche.webp'
    );
    expect(resolveImageUrl('https://cdn.example.com/path/café 1.webp')).toBe(
      'https://cdn.example.com/path/caf%C3%A9%201.webp'
    );
    expect(resolveImageUrl('https://[::1')).toBe('https://[::1');
  });

  it('builds responsive image sources for card, detail, and missing assets', () => {
    const missing = getResponsiveImageSource('assets/images/does-not-exist-xyz.webp');
    expect(missing.src).toBe('/assets/images/does-not-exist-xyz.webp');
    expect(missing.srcset).toBeUndefined();
    expect(missing.sizes).toBeUndefined();

    const nonAsset = getResponsiveImageSource('https://cdn.example.com/pic.webp');
    expect(nonAsset.src).toBe('https://cdn.example.com/pic.webp');
    expect(nonAsset.srcset).toBeUndefined();

    const first = getProducts()[0];
    const card = getProductCardImageSource(first.image_path);
    expect(card.src).toBeTruthy();
    if (card.srcset) {
      expect(card.sizes).toBe(PRODUCT_CARD_IMAGE_SIZES);
    }

    const detail = getProductDetailImageSource(first.image_path);
    expect(detail.src).toBeTruthy();
    if (detail.srcset) {
      expect(detail.sizes).toBe(PRODUCT_DETAIL_IMAGE_SIZES);
    }
  });
});

describe('catalog products, SKUs, price index & structured data', () => {
  it('returns active in-stock products with unique SKUs and a cart price index', () => {
    const products = getProducts();
    const withSku = getProductsWithSku();
    expect(products.length).toBeGreaterThan(0);
    expect(withSku.length).toBe(products.length);
    expect(getProductsWithSku()).toBe(withSku);

    const first = withSku[0];
    expect(getProductSku(first.product)).toBeTruthy();
    expect(getProductBySku(first.sku)).toEqual(first);
    expect(getProductBySku('non-existent-sku-xyz')).toBeUndefined();

    const priceIndex = getCartPriceIndex();
    expect(getCartPriceIndex()).toBe(priceIndex);
    expect(priceIndex[first.sku]).toEqual([first.product.price, first.product.discount || 0, 1]);
  });

  it('maps ProductWithSku to structured data and filters search-excluded categories', () => {
    const first = getProductsWithSku()[0];
    const ld = toStructuredDataProduct(first);
    expect(ld.sku).toBe(first.sku);
    expect(ld.name).toBe(first.product.name);
    expect(ld.price).toBe(Math.max(first.product.price - (first.product.discount || 0), 0));
    expect(ld.image).toMatch(/^https?:\/\//);

    const searchable = getSearchableProductsWithSku();
    expect(searchable.length).toBeGreaterThan(0);
    expect(searchable.every(({ product }) => !isSearchExcludedCategory(product.category))).toBe(
      true
    );
    expect(isSearchExcludedCategory('Cervezas')).toBe(true);
    expect(isSearchExcludedCategory('Despensa')).toBe(false);
    expect(isSearchExcludedCategory('')).toBe(false);
  });
});

describe('catalog storefront experience, references & bundles', () => {
  it('resolves storefront experience, trust/status items, home sections, and bundles', () => {
    const exp = getStorefrontExperience();
    expect(exp).toBeTruthy();
    expect(Array.isArray(getStorefrontTrustItems())).toBe(true);
    expect(Array.isArray(getStorefrontStatusItems())).toBe(true);
    expect(Array.isArray(getStorefrontCompanionRules())).toBe(true);

    expect(getHomePrimaryCategories().length).toBeGreaterThan(0);
    expect(Array.isArray(getHomeSecondaryCategories())).toBe(true);
    expect(Array.isArray(getHomeFeaturedDeals())).toBe(true);
    expect(Array.isArray(getHomeQuickPicks())).toBe(true);
    expect(Array.isArray(getHomeFeaturedStaples())).toBe(true);

    const bundles = getStorefrontBundles();
    expect(Array.isArray(bundles)).toBe(true);
    for (const bundle of bundles) {
      expect(typeof bundle.totalPrice).toBe('number');
      expect(typeof bundle.savingsPercent).toBe('number');
    }
  });

  it('resolves product references with deduplication and ignores unknown references', () => {
    const first = getProductsWithSku()[0];
    const ref = { category: first.product.category, name: first.product.name };
    const resolved = getProductByReference(ref);
    expect(resolved?.product.name).toBe(first.product.name);
    expect(resolved?.product.category).toBe(first.product.category);
    expect(getProductByReference({ category: 'NoSuch', name: 'Missing' })).toBeUndefined();

    const list = getProductsByReferences([ref, ref, { category: 'NoSuch', name: 'Missing' }]);
    expect(list).toHaveLength(1);
    expect(list[0].sku).toBe(resolved?.sku);
  });
});

describe('catalog categories, routes & navigation groups', () => {
  it('resolves category lookups, labels, descriptions, slugs, and paths', () => {
    const active = getActiveCategories();
    const keys = getCategoryKeys();
    expect(active.length).toBeGreaterThan(0);
    expect(keys).toEqual(active.map((c) => c.key));

    const first = active[0];
    expect(getCategoryByKey(first.key)?.key).toBe(first.key);
    expect(getCategoryByKey('')).toBeUndefined();
    expect(getCategoryBySlug(first.slug)?.key).toBe(first.key);
    expect(getCategoryBySlug('')).toBeUndefined();
    expect(resolveCategoryParamToKey(first.slug)).toBe(first.key);
    expect(resolveCategoryParamToKey(first.key)).toBe(first.key);
    expect(resolveCategoryParamToKey('unknown-cat-xyz')).toBeNull();

    expect(getCategoryLabel(first.key)).toBeTruthy();
    expect(getCategoryLabel('UnknownKey')).toBe('UnknownKey');
    expect(getCategoryDescription(first.key)).toBeTruthy();
    expect(getCategoryDescription('UnknownKey')).toContain('UnknownKey');
    expect(getCategorySlug(first.key)).toBe(first.slug);
    expect(getCategorySlug('UnknownKey')).toBe('UnknownKey');
    expect(getLegacyCategoryPath(first.key)).toBe(`/pages/${first.slug}.html`);
    expect(getModernCategoryPath(first.key)).toBe(`/${first.slug}/`);
  });

  it('indexes products by category, builds route params, nav groups, and metadata', () => {
    const active = getActiveCategories();
    const first = active[0];
    expect(Array.isArray(getProductsByCategory(first.key))).toBe(true);
    expect(getProductsByCategory('NonExistentCategory')).toEqual([]);

    const routes = getCategoryRouteParams();
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.some((r) => r.categoryKey === first.key)).toBe(true);

    const groups = getNavigationGroups();
    expect(groups.length).toBeGreaterThan(0);
    expect(getNavigationGroups()).toBe(groups);
    expect(catalogMeta).toHaveProperty('version');
    expect(catalogMeta).toHaveProperty('lastUpdated');
  });
});
