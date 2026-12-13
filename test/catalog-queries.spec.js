import { describe, expect, it, vi } from 'vitest';
import {
  getAlcoholCategories,
  getCategoryNavGroupId,
  getProducts,
  getActiveCategories,
  getCategoryByKey,
  getHomeAlMayor,
  getHomeFeaturedDeals,
  getHomePrimaryCategories,
  getModernCategoryPath,
  getProductsByCategory,
  getStorefrontBundles,
  getNavigationGroups,
  getProductByReference,
  getProductsByReferences,
  getSearchableProductsWithSku,
  isSearchExcludedCategory,
} from '../astro-poc/src/lib/catalog.ts';
import { formatCurrency } from '../astro-poc/src/lib/formatting.ts';

describe('getProducts', () => {
  it('returns a non-empty array of products', () => {
    const products = getProducts();
    expect(Array.isArray(products)).toBe(true);
    expect(products.length).toBeGreaterThan(0);
  });

  it('does not include archived products', () => {
    const products = getProducts();
    const archived = products.filter((p) => p.is_archived === true);
    expect(archived.length).toBe(0);
  });

  it('does not include out-of-stock products', () => {
    const products = getProducts();
    const noStock = products.filter((p) => p.stock === false);
    expect(noStock.length).toBe(0);
  });

  it('each product has a name and category', () => {
    const products = getProducts();
    products.forEach((p) => {
      expect(p.name).toBeTruthy();
      expect(p.category).toBeTruthy();
    });
  });
});

describe('getActiveCategories', () => {
  it('returns a non-empty array', () => {
    const categories = getActiveCategories();
    expect(Array.isArray(categories)).toBe(true);
    expect(categories.length).toBeGreaterThan(0);
  });

  it('does not include categories marked inactive', () => {
    const categories = getActiveCategories();
    const inactive = categories.filter((c) => c.active === false);
    expect(inactive.length).toBe(0);
  });
});

describe('getCategoryByKey', () => {
  it('finds an existing category by key', () => {
    const category = getCategoryByKey('Despensa');
    expect(category).toBeDefined();
    expect(category?.key).toBe('Despensa');
  });

  it('is case-insensitive', () => {
    const category = getCategoryByKey('despensa');
    expect(category).toBeDefined();
    expect(category?.key).toBe('Despensa');
  });

  it('trims whitespace from the key', () => {
    const category = getCategoryByKey('  Despensa  ');
    expect(category).toBeDefined();
    expect(category?.key).toBe('Despensa');
  });

  it('returns undefined for a non-existent key', () => {
    const category = getCategoryByKey('NoExiste');
    expect(category).toBeUndefined();
  });
});

describe('getModernCategoryPath', () => {
  // The product breadcrumb consumes this helper (plan 237).
  it('builds the modern path from the registry slug', () => {
    expect(getModernCategoryPath('bebidas')).toBe('/bebidas/');
  });

  it('uses the registry slug when it differs from the category key', async () => {
    vi.resetModules();
    vi.doMock('../astro-poc/src/data/categories.json', () => ({
      default: {
        categories: [
          {
            id: 'Bebidas',
            key: 'Bebidas',
            slug: 'bebidas-retail',
            display_name: { default: 'Bebidas' },
          },
        ],
      },
    }));
    try {
      const { getModernCategoryPath: getPathWithFixture } =
        await import('../astro-poc/src/lib/catalog.ts');
      expect(getPathWithFixture('Bebidas')).toBe('/bebidas-retail/');
    } finally {
      vi.doUnmock('../astro-poc/src/data/categories.json');
      vi.resetModules();
    }
  });

  it('falls back to the category key when the category is missing', () => {
    expect(getModernCategoryPath('CategoriaInexistente')).toBe('/CategoriaInexistente/');
  });
});

describe('storefront search catalog', () => {
  it('excludes every category assigned to the alcohol navigation group', () => {
    const alcoholKeys = new Set(
      getActiveCategories()
        .filter((category) => category.nav_group === 'alcohol')
        .map((category) => category.key)
    );
    expect(alcoholKeys.size).toBeGreaterThan(0);

    const searchable = getSearchableProductsWithSku();
    expect(searchable.length).toBeGreaterThan(0);
    searchable.forEach(({ product }) => {
      expect(alcoholKeys.has(product.category)).toBe(false);
      expect(isSearchExcludedCategory(product.category)).toBe(false);
    });
  });

  it('keeps ordinary products such as coffee searchable', () => {
    const searchable = getSearchableProductsWithSku();
    expect(
      searchable.some(({ product }) =>
        /caf[eé]/i.test(`${product.name} ${product.description || ''}`)
      )
    ).toBe(true);
  });

  it('classifies all current alcohol categories as search-excluded', () => {
    for (const categoryKey of ['Cervezas', 'Vinos', 'Espumantes', 'Piscos']) {
      expect(isSearchExcludedCategory(categoryKey)).toBe(true);
    }
  });
});

describe('getHomeFeaturedDeals', () => {
  it('returns at most 4 products', () => {
    const deals = getHomeFeaturedDeals();
    expect(Array.isArray(deals)).toBe(true);
    expect(deals.length).toBeLessThanOrEqual(4);
  });

  it('each deal has a discount greater than 0', () => {
    const deals = getHomeFeaturedDeals();
    deals.forEach(({ product }) => {
      expect(Number(product.discount)).toBeGreaterThan(0);
    });
  });

  it('never promotes alcohol on the home page', () => {
    const deals = getHomeFeaturedDeals();
    deals.forEach(({ product }) => {
      expect(isSearchExcludedCategory(product.category)).toBe(false);
    });
  });
});

describe('Artesanales category (plan 312)', () => {
  it('resolves the 3 homemade preparations with positive prices', () => {
    const items = getProductsByCategory('Artesanales');
    expect(items).toHaveLength(3);
    items.forEach(({ product }) => {
      expect(product.category).toBe('Artesanales');
      expect(product.price).toBeGreaterThan(0);
      expect(product.stock).toBe(true);
    });
  });

  it('is a home primary category so its strip renders on the home page', () => {
    const keys = getHomePrimaryCategories().map((c) => c.key);
    expect(keys).toContain('Artesanales');
  });
});

describe('getHomeAlMayor (plan 313)', () => {
  it('returns configured dispatch days and resolvable items', () => {
    const { dispatchDays, items } = getHomeAlMayor();
    expect(dispatchDays.length).toBeGreaterThan(0);
    expect(items.length).toBeGreaterThan(0);
    items.forEach(({ product }) => {
      expect(product.price).toBeGreaterThan(0);
      expect(product.is_archived).not.toBe(true);
    });
  });

  it('includes the operator list, resolving out-of-stock catalog items (encargo ≠ menoreo)', () => {
    const { items } = getHomeAlMayor();
    const names = items.map(({ product }) => product.name);
    expect(names).toContain('Mont Blanc • Harina sin polvos'); // stock:false en menoreo
    expect(names).toContain('PAN • Harina de Maiz');
    expect(names).toContain('Confort • Papel Sanitario');
    expect(names).toContain('Coca-Cola 3L');
  });

  it('Felix is a single catalog SKU sold both retail and Al Mayor', () => {
    const { items } = getHomeAlMayor();
    const felix = items.find(({ product }) => /Felix/.test(product.name));
    expect(felix).toBeTruthy();
    expect(felix.product.category).toBe('Mascotas');
    expect(
      getProductsByCategory('Mascotas').some(({ product }) => /Felix/.test(product.name))
    ).toBe(true);
  });
});

describe('Alcohol categories (plan 314)', () => {
  it('exposes Cervezas, Vinos, Espumantes, Piscos and Rones for the hub', () => {
    const keys = getAlcoholCategories().map((c) => c.key);
    expect(keys).toEqual(
      expect.arrayContaining(['Cervezas', 'Vinos', 'Espumantes', 'Piscos', 'Rones'])
    );
  });

  it('resolves the nav group id per category', () => {
    expect(getCategoryNavGroupId('Cervezas')).toBe('alcohol');
    expect(getCategoryNavGroupId('Rones')).toBe('alcohol');
    expect(getCategoryNavGroupId('Despensa')).not.toBe('alcohol');
    expect(getCategoryNavGroupId('')).toBeUndefined();
  });
});

describe('getStorefrontBundles', () => {
  it('returns a non-empty array', () => {
    const bundles = getStorefrontBundles();
    expect(Array.isArray(bundles)).toBe(true);
    expect(bundles.length).toBeGreaterThan(0);
  });

  it('each bundle has a totalPrice > 0', () => {
    const bundles = getStorefrontBundles();
    bundles.forEach((bundle) => {
      expect(bundle.totalPrice).toBeGreaterThan(0);
      expect(bundle.itemsResolved.length).toBeGreaterThan(0);
    });
  });
});

describe('getNavigationGroups', () => {
  it('returns a non-empty array of groups', () => {
    const groups = getNavigationGroups();
    expect(Array.isArray(groups)).toBe(true);
    expect(groups.length).toBeGreaterThan(0);
  });

  it('each group has an id, label, and categories array', () => {
    const groups = getNavigationGroups();
    groups.forEach((group) => {
      expect(group.id).toBeTruthy();
      expect(group.label).toBeTruthy();
      expect(Array.isArray(group.categories)).toBe(true);
    });
  });

  it('each category in a group has key, slug, label, legacyPath, and modernPath', () => {
    const groups = getNavigationGroups();
    groups.forEach((group) => {
      group.categories.forEach((cat) => {
        expect(cat.key).toBeTruthy();
        expect(cat.slug).toBeTruthy();
        expect(cat.label).toBeTruthy();
        expect(cat.legacyPath).toMatch(/^\/pages\//);
        expect(cat.modernPath).toMatch(/^\/.*\/$/);
      });
    });
  });
});

describe('getProductByReference', () => {
  it('finds an existing product by category and name', () => {
    const product = getProductByReference({ category: 'Bebidas', name: 'Coca-Cola 2L' });
    expect(product).toBeDefined();
    expect(product?.product.name).toBe('Coca-Cola 2L');
    expect(product?.product.category).toBe('Bebidas');
  });

  it('returns undefined for a non-existent product', () => {
    const product = getProductByReference({ category: 'NoExiste', name: 'NoExiste' });
    expect(product).toBeUndefined();
  });
});

describe('getProductsByReferences', () => {
  it('resolves multiple references without duplicates', () => {
    const refs = [
      { category: 'Bebidas', name: 'Coca-Cola 2L' },
      { category: 'Limpiezayaseo', name: 'Toalla Papel Nova Clásica' },
    ];
    const products = getProductsByReferences(refs);
    expect(products.length).toBe(2);
    expect(products[0].sku).toBeTruthy();
    expect(products[1].sku).toBeTruthy();
  });

  it('deduplicates when the same reference appears twice', () => {
    const refs = [
      { category: 'Bebidas', name: 'Coca-Cola 2L' },
      { category: 'Bebidas', name: 'Coca-Cola 2L' },
    ];
    const products = getProductsByReferences(refs);
    expect(products.length).toBe(1);
  });
});

describe('formatCurrency', () => {
  it('formats a number as CLP currency', () => {
    const formatted = formatCurrency(1990);
    expect(formatted).toContain('$');
    expect(formatted).toContain('1');
  });

  it('formats zero when no value is provided', () => {
    const formatted = formatCurrency(undefined);
    expect(formatted).toContain('$');
    expect(formatted).toContain('0');
  });
});
