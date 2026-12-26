import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AdminApiError } from '../errors.js';
import { EbanoError } from '../errors.js';
import { productSummary } from '../format.js';
import type { Product, ProductPatch } from '../types.js';
import {
  guarded,
  jsonResult,
  requireWrites,
  type ToolContext,
  type ToolTextResult,
} from './helpers.js';

const IMAGE_PATH = /^assets\/images\/.+\.(?:webp|jpg|jpeg|png|avif|gif)$/i;
const AVIF_PATH = /^assets\/images\/.+\.avif$/i;

// Plan 296 Fase 1.5: reject traversal/Windows separators in image paths,
// matching the admin schema and product-contract validators.
// Canonical validation rules copied verbatim from
// admin/content-manager/src/shared/schemas/product.ts (plan 306).
const RASTER_IMAGE_EXTENSIONS = new Set(['.webp', '.png', '.jpg', '.jpeg']); // product.ts:19
const CATEGORY_PATTERN = /^[A-Za-z0-9À-ÿ ._'&()-]*$/; // product.ts:53
const DISCOUNT_EXCEEDS_PRICE_MESSAGE = (discount: number, price: number): string =>
  `Discount (${discount}) cannot exceed price (${price})`; // product.ts:118
const AVIF_COMPANION_MESSAGE = 'image_avif_path is required for raster product images'; // product.ts:132

const hasUnsafeImagePath = (value: string): boolean => value.includes('..') || value.includes('\\');

const imagePathInput = z
  .string()
  .regex(
    IMAGE_PATH,
    'image_path debe estar bajo assets/images/ con extensión webp/jpg/png/avif/gif'
  )
  .refine((value) => !hasUnsafeImagePath(value), 'image_path no puede contener ".." ni "\\".');

const avifPathInput = z
  .string()
  .regex(AVIF_PATH, 'image_avif_path debe estar bajo assets/images/ con extensión .avif')
  .refine((value) => !hasUnsafeImagePath(value), 'image_avif_path no puede contener ".." ni "\\".');

const categoryInput = z
  .string()
  .max(50)
  .regex(CATEGORY_PATTERN, "La categoría solo puede contener letras, números, espacios, y ._'-&()")
  .refine((value) => value.trim().length > 0, 'La categoría es obligatoria');

function isSafeLocalAssetPath(value: string): boolean {
  const normalized = value.trim();
  if (/^https?:\/\//i.test(normalized)) return false;
  if (normalized.includes('..') || normalized.includes('\\')) return false;
  return true;
}

// Copied from product.ts:28-34 (plan 154/306).
function requiresAvifCompanion(value: string): boolean {
  if (!value || !isSafeLocalAssetPath(value)) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const ext = trimmed.slice(trimmed.lastIndexOf('.')).toLowerCase();
  return RASTER_IMAGE_EXTENSIONS.has(ext);
}

// Evaluates the canonical productSchema superRefine (product.ts:113-134)
// against the fresh product merged with a partial update. product_update
// already reads before writing, so no extra read is introduced.
function assertCanonicalMergedProduct(base: Product, changes: ProductPatch): void {
  const merged = { ...base, ...changes } as Product;
  if (merged.discount > merged.price) {
    throw new EbanoError(
      'VALIDATION_ERROR',
      DISCOUNT_EXCEEDS_PRICE_MESSAGE(merged.discount, merged.price)
    );
  }
  if (merged.category.trim().length === 0) {
    throw new EbanoError('VALIDATION_ERROR', 'La categoría es obligatoria'); // product.ts:125
  }
  if (!CATEGORY_PATTERN.test(merged.category)) {
    throw new EbanoError(
      'VALIDATION_ERROR',
      "La categoría solo puede contener letras, números, espacios, y ._'-&()"
    );
  }
  if (requiresAvifCompanion(merged.image_path) && !merged.image_avif_path?.trim()) {
    throw new EbanoError('VALIDATION_ERROR', AVIF_COMPANION_MESSAGE);
  }
}

// Schemas zod propios de los tools MCP; los campos de producto espejan
// admin/content-manager/src/shared/schemas/product.ts (productReadSchema) y
// los tipos de respuesta viven en types.ts derivados del OpenAPI generado.
const productSearchInput = z.object({
  q: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe('Texto a buscar en nombre, descripción o categoría.'),
  category: z.string().trim().min(1).max(50).optional(),
  min_price: z.number().int().nonnegative().optional(),
  max_price: z.number().int().nonnegative().optional(),
  out_of_stock: z.boolean().optional().describe('true = solo agotados; omitir = ambos.'),
  archived: z.boolean().optional().describe('true = solo archivados; false = solo activos.'),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(50).default(20),
});

const productGetInput = z.object({ id: z.string().min(1).max(100) });

const productHistoryInput = z.object({
  product_id: z.string().min(1).max(100).optional(),
  product_name: z.string().trim().min(1).max(200).optional(),
  limit: z.number().int().min(1).max(100).default(20),
});

const productCreateInput = z
  .object({
    command_id: z.string().uuid().optional().describe('Reutilízalo para reintentar sin duplicar.'),
    name: z.string().trim().min(1).max(200),
    price: z.number().int().positive().max(1_000_000),
    category: categoryInput,
    description: z.string().max(1000).optional(),
    discount: z.number().int().nonnegative().optional(),
    stock: z.boolean().optional(),
    image_path: imagePathInput.optional(),
    image_avif_path: avifPathInput.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.discount !== undefined && data.discount > data.price) {
      ctx.addIssue({
        code: 'custom',
        path: ['discount'],
        message: DISCOUNT_EXCEEDS_PRICE_MESSAGE(data.discount, data.price),
      });
    }
    if (requiresAvifCompanion(data.image_path ?? '') && !data.image_avif_path?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['image_avif_path'],
        message: AVIF_COMPANION_MESSAGE,
      });
    }
  });

const productUpdateInput = z
  .object({
    id: z.string().min(1).max(100),
    command_id: z.string().uuid().optional().describe('Reutilízalo para reintentar sin duplicar.'),
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(1000).optional(),
    price: z.number().int().positive().max(1_000_000).optional(),
    discount: z.number().int().nonnegative().optional(),
    stock: z.boolean().optional(),
    category: categoryInput.optional(),
    image_path: imagePathInput.optional(),
    image_avif_path: avifPathInput.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.price !== undefined && data.discount !== undefined && data.discount > data.price) {
      ctx.addIssue({
        code: 'custom',
        path: ['discount'],
        message: DISCOUNT_EXCEEDS_PRICE_MESSAGE(data.discount, data.price),
      });
    }
  });

const PRODUCT_IMAGE_FILENAME = /^[^/\\]+\.(?:png|jpe?g|webp|avif)$/i;
// Espeja MEDIA_UPLOAD_MAX_BYTES (shared/schemas/mediaIntent.ts:35, plan 308).
const MAX_MEDIA_UPLOAD_BYTES = 10 * 1024 * 1024;
const BASE64_SCHEMA = /^[A-Za-z0-9+/]*={0,2}$/;

const hasControlCharacters = (value: string): boolean =>
  Array.from(value).some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });

const productImageUploadInput = z
  .object({
    filename: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(
        PRODUCT_IMAGE_FILENAME,
        'filename debe ser un archivo png, jpg, jpeg, webp o avif sin rutas.'
      )
      .refine(
        (value) => !value.includes('..') && !hasControlCharacters(value),
        'filename no puede contener ".." ni caracteres de control.'
      ),
    content_base64: z
      .string()
      .min(1)
      .describe('Bytes de la imagen en base64 (máximo 10 MB ya decodificados).'),
    category_key: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe('Clave de categoría que define la carpeta destino (ej. aseo, despensa).'),
    product_id: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe(
        'Id de producto existente para derivar su categoría si no indicas category_key; el upload no modifica el producto.'
      ),
  })
  .superRefine((data, ctx) => {
    if (!data.category_key && !data.product_id) {
      ctx.addIssue({
        code: 'custom',
        path: ['category_key'],
        message: 'Indica category_key o product_id para ubicar la imagen en su carpeta.',
      });
    }
  });

function decodeBase64Image(value: string): Buffer {
  const normalized = value.replace(/\s+/g, '');
  if (!normalized || normalized.length % 4 !== 0 || !BASE64_SCHEMA.test(normalized)) {
    throw new EbanoError('VALIDATION_ERROR', 'content_base64 no es base64 válido.');
  }
  const padding = normalized.endsWith('==') ? 2 : normalized.endsWith('=') ? 1 : 0;
  const estimatedBytes = (normalized.length / 4) * 3 - padding;
  if (estimatedBytes > MAX_MEDIA_UPLOAD_BYTES) {
    throw new EbanoError(
      'VALIDATION_ERROR',
      `La imagen supera el máximo de ${MAX_MEDIA_UPLOAD_BYTES / (1024 * 1024)} MB.`
    );
  }
  const decoded = Buffer.from(normalized, 'base64');
  if (decoded.length === 0) {
    throw new EbanoError('VALIDATION_ERROR', 'content_base64 está vacío.');
  }
  if (decoded.length > MAX_MEDIA_UPLOAD_BYTES) {
    throw new EbanoError(
      'VALIDATION_ERROR',
      `La imagen supera el máximo de ${MAX_MEDIA_UPLOAD_BYTES / (1024 * 1024)} MB.`
    );
  }
  return decoded;
}

const BULK_ACTIONS = [
  'set_discount_percent',
  'set_discount_fixed',
  'set_stock',
  'set_price_delta_percent',
  'set_category',
] as const;

const productBulkInput = z.object({
  command_id: z.string().uuid().optional(),
  action: z.enum(BULK_ACTIONS),
  value: z.union([z.number(), z.boolean(), z.string()]),
  product_ids: z.array(z.string().min(1)).min(1).max(100),
  mode: z.enum(['preview', 'apply']).default('preview'),
  confirm: z.boolean().default(false),
});

const productIdInput = z.object({ id: z.string().min(1).max(100) });

const productDeleteInput = z.object({
  id: z.string().min(1).max(100),
  confirm: z.boolean().default(false),
});

function validateBulkValue(
  action: (typeof BULK_ACTIONS)[number],
  value: number | boolean | string
): void {
  if (action === 'set_stock' && typeof value !== 'boolean') {
    throw new EbanoError('VALIDATION_ERROR', 'set_stock exige un value booleano.');
  }
  if (action === 'set_category' && (typeof value !== 'string' || value.trim() === '')) {
    throw new EbanoError('VALIDATION_ERROR', 'set_category exige un value string no vacío.');
  }
  if (
    action !== 'set_stock' &&
    action !== 'set_category' &&
    (typeof value !== 'number' || !Number.isFinite(value))
  ) {
    throw new EbanoError('VALIDATION_ERROR', `${action} exige un value numérico finito.`);
  }
}

async function updateWithRetry(
  ctx: ToolContext,
  id: string,
  changes: ProductPatch,
  commandId?: string
): Promise<{
  product: Product;
  response: Awaited<ReturnType<ToolContext['admin']['updateProduct']>>;
  retried: boolean;
}> {
  const first = await ctx.admin.getProduct(id);
  assertCanonicalMergedProduct(first, changes);

  try {
    const response = await ctx.admin.updateProduct(id, first.rev, changes, commandId);
    const product = response.product ?? (await ctx.admin.getProduct(id));
    return { product, response, retried: false };
  } catch (error) {
    if (!(error instanceof AdminApiError) || error.status !== 409) throw error;

    const fresh = await ctx.admin.getProduct(id);
    assertCanonicalMergedProduct(fresh, changes);
    try {
      const response = await ctx.admin.updateProduct(id, fresh.rev, changes, commandId);
      const product = response.product ?? (await ctx.admin.getProduct(id));
      return { product, response, retried: true };
    } catch (retryError) {
      if (retryError instanceof AdminApiError && retryError.status === 409) {
        throw new EbanoError(
          'CONFLICT',
          `El producto ${id} cambió mientras se editaba. Revisa el estado actual y reintenta.`,
          { current: productSummary(fresh) }
        );
      }
      throw retryError;
    }
  }
}

export function registerCatalogTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'product_search',
    {
      title: 'Buscar productos',
      description:
        'Busca productos por texto, categoría, precio, stock o estado de archivo. Devuelve una página compacta con precio efectivo.',
      inputSchema: productSearchInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productSearchInput>): Promise<ToolTextResult> => {
      const result = await ctx.admin.listProducts(args);
      return jsonResult(
        {
          page: result.page,
          limit: result.limit,
          total: result.total,
          items: result.items.map(productSummary),
        },
        `Encontré ${result.total} producto(s); página ${result.page} con ${result.items.length}.`
      );
    })
  );

  server.registerTool(
    'product_get',
    {
      title: 'Obtener producto',
      description:
        'Devuelve un producto por id o SKU, con precio efectivo, descuento, stock, categoría, imágenes y revisión.',
      inputSchema: productGetInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async ({ id }: z.infer<typeof productGetInput>): Promise<ToolTextResult> => {
      const product = await ctx.admin.getProduct(id);
      return jsonResult(
        {
          ...productSummary(product),
          description: product.description,
          sku: product.sku ?? null,
          brand: product.brand ?? null,
          image_path: product.image_path ?? '',
          image_avif_path: product.image_avif_path ?? '',
          discount_percentage: product.discount_percentage,
          order: product.order,
        },
        `${product.name}: ${product.price} CLP con descuento ${product.discount} (efectivo ${product.discounted_price}).`
      );
    })
  );

  server.registerTool(
    'product_history',
    {
      title: 'Historial de producto',
      description:
        'Lee el historial append-only del catálogo, filtrado por producto. Devuelve las entradas más recientes primero.',
      inputSchema: productHistoryInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productHistoryInput>): Promise<ToolTextResult> => {
      const history = await ctx.admin.getHistory();
      const byId = args.product_id?.toLowerCase();
      const byName = args.product_name?.toLowerCase();
      const filtered = history.entries.filter((entry) => {
        if (byId && entry.product_id?.toLowerCase() !== byId) return false;
        if (byName && !entry.product_name?.toLowerCase().includes(byName)) return false;
        return true;
      });
      const entries = filtered.slice(0, args.limit);
      return jsonResult(
        {
          total_products: history.total_products,
          products_with_history: history.products_with_history,
          matched: filtered.length,
          entries,
        },
        `${entries.length} entrada(s) de historial${byId || byName ? ' para el filtro' : ''}.`
      );
    })
  );

  server.registerTool(
    'product_create',
    {
      title: 'Crear producto',
      description:
        'Crea un producto en el catálogo. Valida nombre, precio CLP, categoría e imágenes; el admin asigna id y revisión. Para foto, llama antes product_image_upload y pasa sus image_path/image_avif_path.',
      inputSchema: productCreateInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productCreateInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      const { command_id, ...payload } = args;
      const response = await ctx.admin.createProduct(payload, command_id);
      const created = response.product ?? null;
      return jsonResult(
        {
          command_id: response.command_id,
          resulting_revision: response.resulting_revision,
          changed_fields: response.changed_fields ?? [],
          deduplicated: response.deduplicated ?? false,
          product: created ? productSummary(created) : null,
        },
        created
          ? `Producto creado: ${created.name} (${created.id ?? created.sku ?? 'sin id'}), precio ${created.price} CLP.`
          : 'El comando ya estaba aplicado; no se creó un duplicado.'
      );
    })
  );

  server.registerTool(
    'product_update',
    {
      title: 'Actualizar producto',
      description:
        'Edita campos de un producto. Lee la revisión fresca y reintenta una vez si hay conflicto; no sobrescribe a ciegas. Usa product_archive/restore para el estado de archivo. Para foto, sube primero con product_image_upload y pasa sus image_path/image_avif_path.',
      inputSchema: productUpdateInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productUpdateInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      const { id, command_id, ...changes } = args;
      if (Object.values(changes).every((value) => value === undefined)) {
        throw new EbanoError('VALIDATION_ERROR', 'No indicaste ningún campo para actualizar.');
      }
      const { product, response, retried } = await updateWithRetry(ctx, id, changes, command_id);
      return jsonResult(
        {
          command_id: response.command_id,
          resulting_revision: response.resulting_revision,
          changed_fields: response.changed_fields ?? [],
          retried,
          product: productSummary(product),
        },
        `Producto actualizado: ${product.name}; revisión ${product.rev}${retried ? ' (reintento tras conflicto)' : ''}.`
      );
    })
  );

  server.registerTool(
    'product_image_upload',
    {
      title: 'Subir imagen de producto',
      description:
        'Sube bytes de una imagen (base64) por la ruta canónica del admin: staging con sniffing de magic bytes, intents variant/avif, espera acotada y apply; devuelve image_path e image_avif_path para product_create o product_update. No escribe archivos ni genera variantes en el MCP; no reintenta uploads: el staging del admin es direccionado por contenido (sha256) y el destino canónico por filename/categoría, así que repetir la misma subida sobrescribe el mismo staging sin duplicar el asset. Si la ruta admin rechaza tipo/tamaño, el error tipado se propaga.',
      inputSchema: productImageUploadInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productImageUploadInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      const bytes = decodeBase64Image(args.content_base64);
      const uploaded = await ctx.admin.uploadMedia({
        filename: args.filename,
        bytes,
        ...(args.category_key ? { categoryKey: args.category_key } : {}),
        ...(args.product_id ? { productId: args.product_id } : {}),
      });
      return jsonResult(
        {
          filename: args.filename,
          image_path: uploaded.image_path,
          image_avif_path: uploaded.image_avif_path,
          content_type: uploaded.content_type,
          size: uploaded.size,
          sha256: uploaded.sha256,
        },
        `Imagen lista: ${uploaded.image_path} (AVIF: ${uploaded.image_avif_path}).`
      );
    })
  );

  server.registerTool(
    'product_bulk_update',
    {
      title: 'Actualización masiva',
      description:
        'Previsualiza o aplica un cambio masivo (descuento, precio, stock, categoría) a 1–100 productos. En modo apply exige confirm: true. El preview muestra los cambios antes de escribir.',
      inputSchema: productBulkInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productBulkInput>): Promise<ToolTextResult> => {
      validateBulkValue(args.action, args.value);
      const commandId = args.command_id ?? crypto.randomUUID();
      const input = {
        command_id: commandId,
        action: args.action,
        value: args.value,
        product_ids: args.product_ids,
      };

      if (args.mode === 'preview') {
        const preview = await ctx.admin.bulkPreview(input);
        return jsonResult(
          {
            mode: 'preview',
            command_id: preview.command_id,
            action: preview.action,
            total_changes: preview.total_changes,
            changes: preview.changes.slice(0, 20),
            truncated: preview.changes.length > 20,
          },
          `Preview: ${preview.total_changes} cambio(s) en ${args.product_ids.length} producto(s). No se escribió nada.`
        );
      }

      requireWrites(ctx);
      if (!args.confirm) {
        throw new EbanoError(
          'CONFIRMATION_REQUIRED',
          'El modo apply exige confirm: true. Ejecuta primero mode="preview" y revisa los cambios.'
        );
      }

      const applied = await ctx.admin.bulkApply(input);
      const deduplicated = applied.deduplicated === true;
      const changes = applied.changes ?? [];
      const changed = applied.changed ?? 0;
      const skipped = applied.skipped ?? 0;
      return jsonResult(
        {
          mode: 'apply',
          command_id: applied.command_id,
          resulting_revision: applied.resulting_revision,
          changed,
          skipped,
          changes: changes.slice(0, 20),
          truncated: changes.length > 20,
          deduplicated,
        },
        deduplicated
          ? 'El comando ya estaba aplicado; no se volvió a aplicar.'
          : `Aplicado: ${changed} producto(s) cambiados, ${skipped} omitidos.`
      );
    })
  );

  server.registerTool(
    'product_archive',
    {
      title: 'Archivar producto',
      description:
        'Marca un producto como archivado (is_archived=true). Es el paso previo obligatorio antes de una purga.',
      inputSchema: productIdInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async ({ id }: z.infer<typeof productIdInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      const { product, response } = await updateWithRetry(ctx, id, { is_archived: true });
      return jsonResult(
        {
          command_id: response.command_id,
          resulting_revision: response.resulting_revision,
          product: productSummary(product),
        },
        `Producto archivado: ${product.name}.`
      );
    })
  );

  server.registerTool(
    'product_restore',
    {
      title: 'Restaurar producto',
      description: 'Desarchiva un producto (is_archived=false).',
      inputSchema: productIdInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async ({ id }: z.infer<typeof productIdInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      const { product, response } = await updateWithRetry(ctx, id, { is_archived: false });
      return jsonResult(
        {
          command_id: response.command_id,
          resulting_revision: response.resulting_revision,
          product: productSummary(product),
        },
        `Producto restaurado: ${product.name}.`
      );
    })
  );

  server.registerTool(
    'product_delete',
    {
      title: 'Purgar producto',
      description:
        'Purga un producto del catálogo. Exige confirm: true y que esté archivado antes (product_archive). La purga NO tiene undo por API: el snapshot before queda en el historial y la recuperación es manual.',
      inputSchema: productDeleteInput,
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof productDeleteInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      if (!args.confirm) {
        throw new EbanoError(
          'CONFIRMATION_REQUIRED',
          'La purga exige confirm: true. Archiva primero y vuelve a llamar con confirm: true.'
        );
      }

      const product = await ctx.admin.getProduct(args.id);
      if (!product.is_archived) {
        throw new EbanoError(
          'VALIDATION_ERROR',
          `El producto "${product.name}" no está archivado. Usa product_archive antes de purgar; no hay purga forzada.`
        );
      }

      const response = await ctx.admin.deleteProduct(args.id, product.rev);
      const operationId = response.command_id ?? null;
      return jsonResult(
        {
          deleted: true,
          product_id: args.id,
          product: productSummary(product),
          operation_id: operationId,
          recovery: {
            undo_api: false,
            history: operationId
              ? `GET /api/v1/history y busca change_set_id=${operationId}`
              : 'GET /api/v1/history (busca la entrada de purga más reciente)',
            backups: 'data/backups/ solo si creaste un backup antes de purgar',
            note: 'La purga es irreversible por API: el change set no se persiste. Recrea el producto con product_create usando el snapshot before del historial.',
          },
        },
        `Producto purgado: ${product.name}. No hay undo por API; el snapshot before quedó en el historial.`
      );
    })
  );
}
