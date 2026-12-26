const assert = require('node:assert/strict');

const { loadCategoryRegistry } = require('../tools/utils/category-registry');
const { loadProductData, validateProductDataContract } = require('../tools/utils/product-contract');
const { getKnownCategoryKeys } = require('../tools/validate-category-registry');

test('product_data.json satisfies product contract', () => {
  const registry = loadCategoryRegistry({ preferRegistry: true });
  const knownCategoryKeys = getKnownCategoryKeys(registry);
  const productData = loadProductData();

  const result = validateProductDataContract(productData, { knownCategoryKeys });

  assert.equal(result.isValid, true, result.errors.join('\n'));
});

test('product contract rejects malformed top-level payload', () => {
  const result = validateProductDataContract({
    version: '',
    last_updated: 'not-a-date',
    rev: -1,
    products: {},
  });

  assert.equal(result.isValid, false);
  assert.equal(
    result.errors.some((error) => error.includes('product_data.version')),
    true
  );
  assert.equal(
    result.errors.some((error) => error.includes('product_data.last_updated')),
    true
  );
  assert.equal(
    result.errors.some((error) => error.includes('product_data.rev')),
    true
  );
  assert.equal(
    result.errors.some((error) => error.includes('product_data.products')),
    true
  );
});

test('product contract rejects invalid product fields and unknown categories', () => {
  const payload = {
    version: 'v1',
    last_updated: '2026-02-13T00:00:00.000Z',
    rev: 0,
    products: [
      {
        name: 'Producto inválido',
        description: 123,
        price: 1000,
        discount: 1200,
        stock: 'yes',
        category: 'inexistente',
        image_path: '../assets/image.jpg',
        image_avif_path: 777,
        order: -1,
        is_archived: 'false',
        rev: 1.5,
        field_last_modified: {
          stock: {
            ts: 'invalid-ts',
            by: '',
            rev: -2,
            base_rev: 'zero',
            changeset_id: '',
          },
        },
      },
    ],
  };

  const knownCategoryKeys = new Set(['abarrotes']);
  const result = validateProductDataContract(payload, { knownCategoryKeys });

  assert.equal(result.isValid, false);
  assert.equal(
    result.errors.some((error) => error.includes('unknown category')),
    true
  );
  // Plan 154: zod superset messages — Discount vs discount, image_path regex, stock boolean, field metadata
  assert.equal(
    result.errors.some((error) => error.toLowerCase().includes('cannot exceed price')),
    true
  );
  assert.equal(
    result.errors.some(
      (error) => error.includes('stock') && error.toLowerCase().includes('boolean')
    ),
    true
  );
  assert.equal(
    result.errors.some(
      (error) =>
        error.includes('image_path') &&
        (error.includes('assets/images') || error.includes('safe local'))
    ),
    true
  );
  assert.equal(
    result.errors.some(
      (error) =>
        error.includes('field_last_modified') && error.includes('ts must be an ISO date string')
    ),
    true
  );
});

test('product contract rejects traversal and backslash image paths (plan 296 F1.5)', () => {
  const knownCategoryKeys = new Set(['abarrotes']);
  const base = {
    name: 'Ruta insegura',
    description: 'ok',
    price: 1000,
    discount: 0,
    stock: true,
    category: 'abarrotes',
    order: 0,
    is_archived: false,
    rev: 0,
    field_last_modified: {},
  };
  for (const [imagePath, avifPath] of [
    ['assets/images/../x.avif', ''],
    ['assets\\images\\x.avif', ''],
    ['assets/images/x.webp', 'assets/images/../x.avif'],
    ['assets/images/x.webp', 'assets\\images\\x.avif'],
  ]) {
    const result = validateProductDataContract(
      {
        version: 'v1',
        last_updated: '2026-12-26T00:00:00.000Z',
        rev: 0,
        products: [{ ...base, image_path: imagePath, image_avif_path: avifPath }],
      },
      { knownCategoryKeys }
    );
    assert.equal(result.isValid, false, `${imagePath} / ${avifPath} should be rejected`);
    assert.equal(
      result.errors.some((error) => /image_(avif_)?path/.test(error)),
      true,
      result.errors.join('\n')
    );
  }
});

test('product contract requires image_avif_path for raster product images', () => {
  const knownCategoryKeys = new Set(['abarrotes']);
  const result = validateProductDataContract(
    {
      version: 'v1',
      last_updated: '2026-02-13T00:00:00.000Z',
      rev: 0,
      products: [
        {
          name: 'Producto sin AVIF',
          description: 'Sin companion AVIF',
          price: 1000,
          discount: 0,
          stock: true,
          category: 'abarrotes',
          image_path: 'assets/images/demo/producto.webp',
          image_avif_path: '',
          order: 0,
          is_archived: false,
          rev: 0,
        },
      ],
    },
    { knownCategoryKeys }
  );

  assert.equal(result.isValid, false);
  assert.equal(
    result.errors.some((error) =>
      error.includes('image_avif_path is required for raster product images')
    ),
    true
  );
});
