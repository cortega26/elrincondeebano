import { describe, expect, it } from 'vitest';
import categoryRegistry from '../tools/utils/category-registry.js';

const {
  REGISTRY_SCHEMA_VERSION,
  convertLegacyCatalogToRegistry,
  convertRegistryToLegacyCatalog,
  validateCategoryRegistry,
  loadCategoryRegistry,
  loadCategoryCatalogFromRegistry,
  loadLegacyCategoryCatalog,
} = categoryRegistry;

describe('category-registry conversions', () => {
  it('converts legacy catalog to registry and back preserving metadata and subcategories', () => {
    const legacy = {
      version: '2026-12-05',
      last_updated: '2026-12-05T00:00:00Z',
      nav_groups: [
        { id: 'alimentos', label: 'Alimentos', order: 10, enabled: true, description: 'Comida' },
        { id: 'oculto', display_name: 'Oculto', order: 'invalid', enabled: false },
      ],
      categories: [
        {
          id: 'despensa',
          product_key: 'Despensa',
          title: 'Despensa',
          slug: 'despensa',
          group_id: 'alimentos',
          order: 1,
          enabled: true,
          subcategories: [
            { id: 'arroz', product_key: 'Arroz', title: 'Arroz', slug: 'arroz', order: 2 },
          ],
        },
        {
          id: 'fallback-cat',
          display_name: { default: '', es: 'Alternativo' },
          enabled: false,
        },
      ],
    };

    const registry = convertLegacyCatalogToRegistry(legacy);
    expect(registry.schema_version).toBe(REGISTRY_SCHEMA_VERSION);
    expect(registry.nav_groups[0]).toMatchObject({
      id: 'alimentos',
      display_name: { default: 'Alimentos' },
      active: true,
      sort_order: 10,
    });
    expect(registry.nav_groups[1]).toMatchObject({
      id: 'oculto',
      display_name: { default: 'Oculto' },
      active: false,
      sort_order: 0,
    });
    expect(registry.categories[0].subcategories[0]).toMatchObject({
      id: 'arroz',
      key: 'Arroz',
      active: true,
      sort_order: 2,
    });
    expect(registry.categories[1].display_name.default).toBe('fallback-cat');

    const roundTripped = convertRegistryToLegacyCatalog(registry);
    expect(roundTripped.version).toBe('2026-12-05');
    expect(roundTripped.nav_groups[0]).toMatchObject({
      id: 'alimentos',
      label: 'Alimentos',
      order: 10,
      enabled: true,
    });
    expect(roundTripped.categories[0].subcategories[0]).toMatchObject({
      id: 'arroz',
      title: 'Arroz',
      product_key: 'Arroz',
    });
  });

  it('handles empty inputs gracefully', () => {
    const reg = convertLegacyCatalogToRegistry();
    expect(reg.nav_groups).toEqual([]);
    expect(reg.categories).toEqual([]);

    const leg = convertRegistryToLegacyCatalog({}, { version: 'v2' });
    expect(leg.version).toBe('v2');
    expect(leg.categories).toEqual([]);
  });
});

describe('category-registry validation and loaders', () => {
  it('reports all schema, duplicate, and unknown nav_group validation errors', () => {
    const result = validateCategoryRegistry({
      schema_version: '0.9',
      nav_groups: [
        { id: '', display_name: { default: '' } },
        { id: 'g1', display_name: { default: '' } },
        { id: 'g1', display_name: { default: 'Dup' } },
      ],
      categories: [
        { id: '', key: '', slug: '', display_name: { default: '' }, nav_group: 'missing' },
        { id: 'c1', key: 'K1', slug: 's1', display_name: { default: 'One' }, nav_group: 'g1' },
        { id: 'c1', key: 'K1', slug: 's1', display_name: { default: 'Two' }, nav_group: 'nope' },
      ],
    });

    expect(result.isValid).toBe(false);
    expect(result.errors).toContain('schema_version must be "1.0"');
    expect(result.errors).toContain('nav_groups[0].id is required');
    expect(result.errors).toContain('nav_groups[1].display_name.default is required');
    expect(result.errors).toContain('Duplicate nav_group id: g1');
    expect(result.errors).toContain('categories[0].id is required');
    expect(result.errors).toContain('Duplicate category id: c1');
    expect(result.errors).toContain('Duplicate category key: K1');
    expect(result.errors).toContain('Duplicate category slug: s1');
    expect(result.errors.some((e) => e.includes('references unknown nav_group "nope"'))).toBe(true);
  });

  it('loads the repository registry and legacy catalog', () => {
    const registry = loadCategoryRegistry({ preferRegistry: true });
    expect(validateCategoryRegistry(registry).isValid).toBe(true);

    const legacyFromRegistry = loadCategoryCatalogFromRegistry({ preferRegistry: true });
    expect(legacyFromRegistry.categories.length).toBeGreaterThan(0);

    const legacy = loadLegacyCategoryCatalog();
    expect(legacy).toHaveProperty('categories');

    const fallbackRegistry = loadCategoryRegistry({ preferRegistry: false });
    expect(fallbackRegistry.schema_version).toBe(REGISTRY_SCHEMA_VERSION);
  });
});
