import { afterEach, describe, expect, it } from 'vitest';
import { makeProduct } from './fakes.js';
import { callJson, makeRig, startHarness, type Harness } from './harness.js';

let harness: Harness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

function contentText(result: unknown): string {
  const blocks = ((result as { content?: unknown }).content ?? []) as Array<{
    type: string;
    text?: string;
  }>;
  return blocks
    .filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('\n');
}

const WRITE_METHODS = new Set([
  'createProduct',
  'updateProduct',
  'batchUpdate',
  'bulkApply',
  'deleteProduct',
]);

function writesCalled(rig: ReturnType<typeof makeRig>): string[] {
  return rig.admin.calls
    .filter((call) => WRITE_METHODS.has(call.method))
    .map((call) => call.method);
}

// Plan 306 Step 2: behavioral contract for the canonical product rules
// (product.ts) mirrored in the MCP tool schemas. The test intentionally does
// not import admin code; it asserts the MCP rejects before writing.
describe('reglas canónicas de producto (plan 306)', () => {
  const baseCreate = { name: 'Producto', price: 1000, category: 'aseo' };

  const invalidCreateCases = [
    {
      label: 'categoría con /',
      args: { ...baseCreate, category: 'aseo/hogar' },
      pattern: /La categoría solo puede contener letras/,
    },
    {
      label: 'categoría con \\',
      args: { ...baseCreate, category: 'aseo\\hogar' },
      pattern: /La categoría solo puede contener letras/,
    },
    {
      label: 'categoría vacía',
      args: { ...baseCreate, category: '   ' },
      pattern: /La categoría es obligatoria/,
    },
    {
      label: 'discount > price',
      args: { ...baseCreate, discount: 1001 },
      pattern: /Discount \(1001\) cannot exceed price \(1000\)/,
    },
    {
      label: 'webp sin AVIF',
      args: { ...baseCreate, image_path: 'assets/images/x.webp' },
      pattern: /image_avif_path is required for raster product images/,
    },
    {
      label: 'png sin AVIF',
      args: { ...baseCreate, image_path: 'assets/images/x.png' },
      pattern: /image_avif_path is required for raster product images/,
    },
    {
      label: 'jpg sin AVIF',
      args: { ...baseCreate, image_path: 'assets/images/x.jpg' },
      pattern: /image_avif_path is required for raster product images/,
    },
    {
      label: 'jpeg sin AVIF',
      args: { ...baseCreate, image_path: 'assets/images/x.jpeg' },
      pattern: /image_avif_path is required for raster product images/,
    },
  ];

  it.each(invalidCreateCases)(
    'product_create rechaza $label antes de llamar al admin',
    async ({ args, pattern }) => {
      const rig = makeRig({ allowWrites: true });
      harness = await startHarness(rig.ctx);

      const result = await harness.client.callTool({
        name: 'product_create',
        arguments: args,
      });

      expect(result.isError).toBe(true);
      expect(contentText(result)).toMatch(pattern);
      expect(writesCalled(rig)).toEqual([]);
    }
  );

  const validCreateCases = [
    {
      label: 'categoría con acentos y símbolos permitidos',
      args: { ...baseCreate, category: "Baño & Cocina ._-'()" },
    },
    {
      label: 'webp con AVIF',
      args: {
        ...baseCreate,
        image_path: 'assets/images/x.webp',
        image_avif_path: 'assets/images/x.avif',
      },
    },
    {
      label: 'png con AVIF',
      args: {
        ...baseCreate,
        image_path: 'assets/images/x.png',
        image_avif_path: 'assets/images/x.avif',
      },
    },
    {
      label: 'imagen AVIF sin companion',
      args: { ...baseCreate, image_path: 'assets/images/x.avif' },
    },
    {
      label: 'discount igual a price',
      args: { ...baseCreate, discount: 1000 },
    },
  ];

  it.each(validCreateCases)('product_create acepta control válido: $label', async ({ args }) => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_create', args);

    expect(result.isError).toBe(false);
    expect(rig.admin.calls.filter((call) => call.method === 'createProduct')).toHaveLength(1);
  });

  const invalidUpdateInputCases = [
    {
      label: 'categoría con /',
      args: { id: 'p1', category: 'aseo/hogar' },
      pattern: /La categoría solo puede contener letras/,
    },
    {
      label: 'discount > price en el payload',
      args: { id: 'p1', price: 500, discount: 600 },
      pattern: /Discount \(600\) cannot exceed price \(500\)/,
    },
  ];

  it.each(invalidUpdateInputCases)(
    'product_update rechaza $label antes de leer o escribir',
    async ({ args, pattern }) => {
      const rig = makeRig({ allowWrites: true });
      harness = await startHarness(rig.ctx);

      const result = await harness.client.callTool({
        name: 'product_update',
        arguments: args,
      });

      expect(result.isError).toBe(true);
      expect(contentText(result)).toMatch(pattern);
      expect(rig.admin.calls).toEqual([]);
    }
  );

  it('product_update rechaza discount > price resultante tras merge con el producto fresco', async () => {
    const rig = makeRig({
      allowWrites: true,
      products: [makeProduct({ id: 'p1', price: 1000, discount: 100 })],
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', { id: 'p1', price: 50 });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Discount (100) cannot exceed price (50)',
    });
    expect(writesCalled(rig)).toEqual([]);
  });

  it('product_update rechaza una imagen raster resultante sin AVIF', async () => {
    const rig = makeRig({
      allowWrites: true,
      products: [makeProduct({ id: 'p1', image_path: '', image_avif_path: '' })],
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', {
      id: 'p1',
      image_path: 'assets/images/nueva.webp',
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'image_avif_path is required for raster product images',
    });
    expect(writesCalled(rig)).toEqual([]);
  });

  it('product_update evalúa la regla AVIF con el image_path fresco, no solo con el patch', async () => {
    const rig = makeRig({
      allowWrites: true,
      products: [
        makeProduct({
          id: 'p1',
          image_path: 'assets/images/actual.avif',
          image_avif_path: '',
        }),
      ],
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', {
      id: 'p1',
      image_path: 'assets/images/nueva.webp',
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'image_avif_path is required for raster product images',
    });
    expect(writesCalled(rig)).toEqual([]);
  });

  const validUpdateCases = [
    { label: 'precio con imagen webp+avif existente', args: { id: 'p1', price: 2100 } },
    {
      label: 'nuevo par webp+avif',
      args: {
        id: 'p1',
        image_path: 'assets/images/nueva.webp',
        image_avif_path: 'assets/images/nueva.avif',
      },
    },
    { label: 'categoría válida', args: { id: 'p1', category: "Baño & Cocina ._-'()" } },
    { label: 'descuento dentro del precio', args: { id: 'p1', discount: 500 } },
  ];

  it.each(validUpdateCases)('product_update acepta control válido: $label', async ({ args }) => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', args);

    expect(result.isError).toBe(false);
    expect(rig.admin.calls.filter((call) => call.method === 'updateProduct')).toHaveLength(1);
  });

  it('product_update acepta cambiar a una imagen AVIF sin companion', async () => {
    const rig = makeRig({
      allowWrites: true,
      products: [makeProduct({ id: 'p1', image_path: '', image_avif_path: '' })],
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', {
      id: 'p1',
      image_path: 'assets/images/solo.avif',
    });

    expect(result.isError).toBe(false);
    expect(rig.admin.calls.filter((call) => call.method === 'updateProduct')).toHaveLength(1);
  });
});
