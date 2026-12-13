import { afterEach, describe, expect, it } from 'vitest';
import { makeProduct } from './fakes.js';
import { callJson, makeRig, startHarness, type Harness } from './harness.js';

let harness: Harness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

describe('tools MCP de catálogo', () => {
  it('lista las 17 tools de la Fase 1', async () => {
    const rig = makeRig();
    harness = await startHarness(rig.ctx);

    const listed = await harness.client.listTools();
    const names = listed.tools.map((tool) => tool.name).sort();

    expect(names).toEqual(
      [
        'catalog_overview',
        'git_push_pending',
        'git_sync',
        'job_status',
        'merge_pr',
        'product_archive',
        'product_bulk_update',
        'product_create',
        'product_delete',
        'product_get',
        'product_history',
        'product_restore',
        'product_search',
        'product_update',
        'publish',
        'publish_preview',
        'system_status',
      ].sort()
    );
    expect(listed.tools.find((tool) => tool.name === 'product_delete')?.annotations).toMatchObject({
      destructiveHint: true,
      readOnlyHint: false,
    });
  });

  it('system_status resume admin y git sin escribir', async () => {
    const rig = makeRig();
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'system_status');

    expect(result.isError).toBe(false);
    expect(result.json.reachable).toBe(true);
    expect(result.json.knows_writes).toBeUndefined();
    expect(result.json.mcp).toEqual({ writes_enabled: false });
    expect(result.json.git).toMatchObject({ branch: 'main', dirty: true });
    expect(rig.admin.calls.some((call) => call.method === 'createProduct')).toBe(false);
  });

  it('catalog_overview cuenta activos, archivados y agotados', async () => {
    const rig = makeRig({
      products: [
        makeProduct({ id: 'p1' }),
        makeProduct({ id: 'p2', is_archived: true, stock: false }),
        makeProduct({ id: 'p3', stock: false, image_path: '' }),
      ],
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'catalog_overview');
    const products = result.json.products as Record<string, unknown>;

    expect(products.active).toBe(2);
    expect(products.archived).toBe(1);
    expect(products.out_of_stock_in_sample).toBe(1);
    expect(products.without_image_in_sample).toBe(1);
  });

  it('product_search pasa filtros y devuelve precio efectivo', async () => {
    const rig = makeRig({
      products: [makeProduct({ id: 'p1', price: 2000, discount: 500 })],
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_search', {
      q: 'toalla',
      archived: false,
      limit: 5,
    });

    const items = result.json.items as Array<Record<string, unknown>>;
    expect(result.isError).toBe(false);
    expect(items[0]).toMatchObject({ id: 'p1', effective_price: 1500 });
    expect(rig.admin.calls.find((call) => call.method === 'listProducts')?.args[0]).toMatchObject({
      q: 'toalla',
      archived: false,
      limit: 5,
    });
  });

  it('product_get incluye detalle y product_history filtra entradas', async () => {
    const rig = makeRig();
    harness = await startHarness(rig.ctx);

    const get = await callJson(harness.client, 'product_get', { id: 'p1' });
    expect(get.json).toMatchObject({ name: 'Toalla Nova', effective_price: 1800 });

    const history = await callJson(harness.client, 'product_history', { product_name: 'toalla' });
    expect(history.json.matched).toBe(1);
    expect(history.json.entries).toHaveLength(1);
  });

  it('bloquea escrituras sin EBANO_ALLOW_WRITES', async () => {
    const rig = makeRig({ allowWrites: false });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_create', {
      name: 'Nuevo',
      price: 1000,
      category: 'aseo',
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'WRITES_DISABLED' });
    expect(rig.admin.calls.some((call) => call.method === 'createProduct')).toBe(false);
  });

  it('product_update reintenta una vez tras un 409 y reporta el reintento', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.updateConflicts = 1;
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', {
      id: 'p1',
      price: 2100,
    });

    expect(result.isError).toBe(false);
    expect(result.json.retried).toBe(true);
    const updates = rig.admin.calls.filter((call) => call.method === 'updateProduct');
    expect(updates).toHaveLength(2);
  });

  it('product_update falla con conflicto persistente y muestra el estado actual', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.updateConflicts = 5;
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_update', {
      id: 'p1',
      price: 2100,
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'CONFLICT' });
  });

  it('product_bulk_update previsualiza en modo lectura y exige confirm al aplicar', async () => {
    const readOnly = makeRig({ allowWrites: false });
    harness = await startHarness(readOnly.ctx);

    const preview = await callJson(harness.client, 'product_bulk_update', {
      action: 'set_discount_percent',
      value: 10,
      product_ids: ['p1'],
    });
    expect(preview.isError).toBe(false);
    expect(preview.json).toMatchObject({ mode: 'preview', total_changes: 1 });
    await harness.close();

    const writable = makeRig({ allowWrites: true });
    harness = await startHarness(writable.ctx);

    const noConfirm = await callJson(harness.client, 'product_bulk_update', {
      action: 'set_discount_percent',
      value: 10,
      product_ids: ['p1'],
      mode: 'apply',
    });
    expect(noConfirm.isError).toBe(true);
    expect(noConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    const applied = await callJson(harness.client, 'product_bulk_update', {
      action: 'set_discount_percent',
      value: 10,
      product_ids: ['p1'],
      mode: 'apply',
      confirm: true,
    });
    expect(applied.isError).toBe(false);
    expect(applied.json).toMatchObject({ mode: 'apply', changed: 1 });
  });

  it('product_bulk_update valida el tipo de value', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_bulk_update', {
      action: 'set_stock',
      value: 1,
      product_ids: ['p1'],
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('product_archive y product_restore escriben is_archived', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const archived = await callJson(harness.client, 'product_archive', { id: 'p1' });
    expect(archived.isError).toBe(false);
    expect(archived.json.product).toMatchObject({ archived: true });

    const restored = await callJson(harness.client, 'product_restore', { id: 'p1' });
    expect(restored.isError).toBe(false);
    expect(restored.json.product).toMatchObject({ archived: false });
  });

  it('product_delete exige confirm, archivado previo y rev fresca', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const noConfirm = await callJson(harness.client, 'product_delete', { id: 'p1' });
    expect(noConfirm.isError).toBe(true);
    expect(noConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });
    expect(rig.admin.calls.some((call) => call.method === 'deleteProduct')).toBe(false);

    const notArchived = await callJson(harness.client, 'product_delete', {
      id: 'p1',
      confirm: true,
    });
    expect(notArchived.isError).toBe(true);
    expect(notArchived.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });

    await rig.admin.updateProduct('p1', 3, { is_archived: true });

    const deleted = await callJson(harness.client, 'product_delete', {
      id: 'p1',
      confirm: true,
    });
    expect(deleted.isError).toBe(false);
    expect(deleted.json).toMatchObject({ deleted: true, operation_id: 'cs-delete' });
    const call = rig.admin.calls.find((entry) => entry.method === 'deleteProduct');
    expect(call?.args).toEqual(['p1', 4]);
  });

  it('product_delete permite force explícito sin archivar', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_delete', {
      id: 'p1',
      confirm: true,
      force: true,
    });

    expect(result.isError).toBe(false);
    expect(result.json).toMatchObject({ deleted: true, force: true });
  });
});
