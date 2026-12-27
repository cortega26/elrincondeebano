import { afterEach, describe, expect, it } from 'vitest';
import { makeProduct } from './fakes.js';
import { callJson, makeRig, startHarness, type Harness } from './harness.js';

let harness: Harness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

describe('tools MCP de catálogo', () => {
  it('lista las 28 tools del MCP', async () => {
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
        'pricing_apply_offer',
        'pricing_audit',
        'pricing_coverage',
        'pricing_map',
        'pricing_product',
        'pricing_promos',
        'pricing_record',
        'pricing_revert_offer',
        'pricing_settings',
        'pricing_unmap',
        'product_archive',
        'product_bulk_update',
        'product_create',
        'product_delete',
        'product_get',
        'product_history',
        'product_image_upload',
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

  it('product_history devuelve las entradas descendentes más recientes primero sin invertir', async () => {
    const rig = makeRig();
    rig.admin.history = {
      total_products: 1,
      products_with_history: 1,
      entries: [
        { product_id: 'p1', product_name: 'Toalla Nova', field: 'price', rev: 5, after: 2100 },
        { product_id: 'p1', product_name: 'Toalla Nova', field: 'stock', rev: 4, after: true },
        { product_id: 'p1', product_name: 'Toalla Nova', field: 'name', rev: 3, after: 'Toalla' },
      ],
    };
    harness = await startHarness(rig.ctx);

    const history = await callJson(harness.client, 'product_history', {
      product_id: 'p1',
      limit: 2,
    });

    const entries = history.json.entries as Array<{ rev: number; field: string }>;
    expect(entries.map((entry) => `${entry.rev}:${entry.field}`)).toEqual(['5:price', '4:stock']);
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

  it('product_bulk_update maneja replay deduplicado sin changes/changed/skipped', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.bulkApply = async (input) => ({
      command_id: input.command_id,
      status: 'ok',
      resulting_revision: 7,
      deduplicated: true,
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_bulk_update', {
      action: 'set_stock',
      value: true,
      product_ids: ['p1'],
      mode: 'apply',
      confirm: true,
    });

    expect(result.isError).toBe(false);
    expect(result.json).toMatchObject({
      mode: 'apply',
      deduplicated: true,
      changed: 0,
      skipped: 0,
      changes: [],
      truncated: false,
    });
    expect(result.text).toContain('ya estaba aplicado');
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

  it('product_delete rechaza force: no permite purgar sin archivar antes', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const listed = await harness.client.listTools();
    const deleteTool = listed.tools.find((tool) => tool.name === 'product_delete');
    expect(
      (deleteTool?.inputSchema as { properties?: Record<string, unknown> })?.properties
    ).not.toHaveProperty('force');

    const result = await callJson(harness.client, 'product_delete', {
      id: 'p1',
      confirm: true,
      force: true,
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(rig.admin.calls.some((call) => call.method === 'deleteProduct')).toBe(false);
  });

  it('product_create/update rechazan rutas de imagen con .. o barra invertida', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const badPaths = [
      ['assets/images/../secret.webp', 'assets/images/../secret.avif'],
      ['assets\\images\\secret.webp', 'assets/images/secret.avif'],
      ['assets/images/secret.avif', 'assets\\images\\secret.avif'],
    ];
    for (const [imagePath, avifPath] of badPaths) {
      const result = await harness.client.callTool({
        name: 'product_create',
        arguments: {
          name: 'Inseguro',
          price: 1000,
          category: 'aseo',
          image_path: imagePath,
          image_avif_path: avifPath,
        },
      });
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result.content)).toMatch(/image_(avif_)?path|Invalid arguments/);
    }
    const update = await harness.client.callTool({
      name: 'product_update',
      arguments: { id: 'p1', image_path: 'assets/images/../x.webp' },
    });
    expect(update.isError).toBe(true);
    expect(rig.admin.calls.some((call) => call.method === 'createProduct')).toBe(false);
    expect(rig.admin.calls.some((call) => call.method === 'updateProduct')).toBe(false);
  });

  it('product_image_upload sube bytes y devuelve paths usables por product_create', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);
    const contentBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
    const expectedBytes = Buffer.from(contentBase64, 'base64');

    const upload = await callJson(harness.client, 'product_image_upload', {
      filename: 'toalla-nueva.png',
      content_base64: contentBase64,
      category_key: 'aseo',
    });

    expect(upload.isError).toBe(false);
    expect(upload.json).toMatchObject({
      filename: 'toalla-nueva.png',
      image_path: 'assets/images/aseo/toalla-nueva-480.webp',
      image_avif_path: 'assets/images/aseo/toalla-nueva.avif',
      content_type: 'image/png',
      size: expectedBytes.length,
    });
    const uploadCall = rig.admin.calls.find((call) => call.method === 'uploadMedia');
    expect(uploadCall).toBeDefined();
    const uploadInput = uploadCall!.args[0] as {
      filename: string;
      bytes: Buffer;
      categoryKey?: string;
    };
    expect(uploadInput.filename).toBe('toalla-nueva.png');
    expect(uploadInput.categoryKey).toBe('aseo');
    expect(uploadInput.bytes.equals(expectedBytes)).toBe(true);

    const created = await callJson(harness.client, 'product_create', {
      name: 'Toalla Nueva',
      price: 1500,
      category: 'aseo',
      image_path: upload.json.image_path,
      image_avif_path: upload.json.image_avif_path,
    });

    expect(created.isError).toBe(false);
    const createCall = rig.admin.calls.find((call) => call.method === 'createProduct');
    expect(createCall?.args[0]).toMatchObject({
      image_path: 'assets/images/aseo/toalla-nueva-480.webp',
      image_avif_path: 'assets/images/aseo/toalla-nueva.avif',
    });
  });

  it('product_image_upload acepta AVIF y devuelve el mismo path para ambos campos', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);
    const contentBase64 = Buffer.from('avif-bytes').toString('base64');

    const upload = await callJson(harness.client, 'product_image_upload', {
      filename: 'Foto.AVIF',
      content_base64: contentBase64,
      product_id: 'p1',
    });

    expect(upload.isError).toBe(false);
    expect(upload.json).toMatchObject({
      image_path: 'assets/images/aseo/foto.avif',
      image_avif_path: 'assets/images/aseo/foto.avif',
      content_type: 'image/avif',
    });
    const input = rig.admin.calls.find((call) => call.method === 'uploadMedia')!.args[0] as {
      productId?: string;
    };
    expect(input.productId).toBe('p1');
  });

  it('product_image_upload rechaza base64 corrupto sin llamar al admin', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_image_upload', {
      filename: 'foto.png',
      content_base64: '%%%no-es-base64%%%',
      category_key: 'aseo',
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'content_base64 no es base64 válido.',
    });
    expect(rig.admin.calls).toEqual([]);
  });

  it('product_image_upload rechaza filename con traversal en el MCP', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);
    const contentBase64 = Buffer.from('png-bytes').toString('base64');

    const result = await harness.client.callTool({
      name: 'product_image_upload',
      arguments: {
        filename: '../x.png',
        content_base64: contentBase64,
        category_key: 'aseo',
      },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toMatch(/filename|Invalid arguments/);
    expect(rig.admin.calls).toEqual([]);
  });

  it('product_image_upload exige category_key o product_id', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);
    const contentBase64 = Buffer.from('png-bytes').toString('base64');

    const result = await harness.client.callTool({
      name: 'product_image_upload',
      arguments: {
        filename: 'foto.png',
        content_base64: contentBase64,
      },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toMatch(/category_key|Invalid arguments/);
    expect(rig.admin.calls).toEqual([]);
  });

  it('product_image_upload bloquea por writes off antes de decodificar', async () => {
    const rig = makeRig({ allowWrites: false });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'product_image_upload', {
      filename: 'foto.png',
      content_base64: '%%%no-es-base64%%%',
      category_key: 'aseo',
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'WRITES_DISABLED' });
    expect(rig.admin.calls).toEqual([]);
  });

  it('job_status consulta un job por id y lista los activos', async () => {
    const rig = makeRig();
    rig.admin.jobs = [
      {
        id: 'job-done',
        type: 'publication',
        status: 'completed',
        progress: 100,
        result: { commit: 'abc1234' },
      },
      {
        id: 'job-running',
        type: 'git-pull',
        status: 'running',
        progress: 45,
        started_at: '2026-12-03T00:00:00.000Z',
      },
    ];
    harness = await startHarness(rig.ctx);

    const byId = await callJson(harness.client, 'job_status', { job_id: 'job-running' });
    expect(byId.isError).toBe(false);
    expect(byId.json).toMatchObject({
      id: 'job-running',
      type: 'git-pull',
      status: 'running',
      progress: 45,
    });

    const listed = await callJson(harness.client, 'job_status');
    expect(listed.isError).toBe(false);
    expect((listed.json.active as Array<{ id: string }>).map((job) => job.id)).toEqual([
      'job-running',
    ]);
  });
});
