import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AdminApiError, EbanoError } from '../errors.js';
import type { PricingMappingInput, PricingRecordInput, PricingSettingsPatch } from '../types.js';
import {
  guarded,
  jsonResult,
  requireWrites,
  type ToolContext,
  type ToolTextResult,
} from './helpers.js';

// Plan 296 Fase 2: tools MCP del dominio privado de precios. El MCP solo
// consume la API del admin (nunca lee ni escribe data/.pricing/ directo).

const PRICING_STATES = [
  'bajo_costo',
  'bajo_piso',
  'riesgo_fin_promo',
  'dato_vencido',
  'sin_mapeo',
  'no_comparable',
  'ok',
] as const;

const nullableClp = z.number().int().nonnegative().max(100_000_000).nullable();

const pricingFields = {
  cost_source: z.enum(['manual', 'lider']).optional(),
  manual_cost: nullableClp.optional(),
  landed_cost: nullableClp.optional(),
  tax_included: z.boolean().optional(),
  pack_quantity: z.number().int().positive().max(10_000).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  competitor_source: z.enum(['none', 'manual', 'lider']).optional(),
  competitor_name: z.string().trim().max(80).nullable().optional(),
  competitor_ean: z.string().trim().max(32).nullable().optional(),
  competitor_sku: z.string().trim().max(64).nullable().optional(),
  competitor_url: z.string().trim().max(300).nullable().optional(),
  competitor_regular_price: nullableClp.optional(),
  competitor_promo_price: nullableClp.optional(),
  promo_type: z.enum(['none', 'price_drop', 'percent', 'multi_buy']).optional(),
  promo_limit_qty: z.number().int().positive().max(10_000).nullable().optional(),
  promo_ends_at: z.string().datetime({ offset: true }).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
};

const PRICING_FIELD_KEYS = Object.keys(pricingFields) as Array<keyof typeof pricingFields>;

const pricingAuditInput = z.object({
  state: z.enum(PRICING_STATES).optional().describe('Filtra por estado de auditoría.'),
  category: z.string().trim().min(1).max(50).optional(),
  limit: z.number().int().min(1).max(500).default(100),
  include_archived: z.boolean().default(false),
});

const pricingCoverageInput = z.object({});

const pricingProductInput = z.object({
  product_id: z.string().trim().min(1).max(100).describe('Id o SKU del producto en el catálogo.'),
});

const pricingMutationFields = {
  product_id: z.string().trim().min(1).max(100).describe('Id o SKU del producto en el catálogo.'),
  expected_rev: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('Revisión esperada de pricing; si se omite se lee la actual y se reintenta una vez.'),
  ...pricingFields,
};

const pricingMapInput = z.object(pricingMutationFields);
const pricingRecordInput = z.object(pricingMutationFields);

const pricingUnmapInput = z.object({
  product_id: z.string().trim().min(1).max(100),
  expected_rev: z.number().int().nonnegative().optional(),
});

const pricingSettingsInput = z.object({
  action: z
    .enum(['read', 'update'])
    .default('read')
    .describe('read (default) devuelve ajustes; update requiere EBANO_ALLOW_WRITES=1.'),
  expected_rev: z.number().int().nonnegative().optional(),
  min_markup_percent: z.number().min(0).max(1000).optional(),
  fixed_fee_clp: z.number().int().nonnegative().max(1_000_000).optional(),
  stale_after_days: z.number().int().min(1).max(365).optional(),
});

function hasPricingFields(args: Record<string, unknown>): boolean {
  return PRICING_FIELD_KEYS.some((key) => args[key] !== undefined);
}

async function withPricingRev<T>(
  ctx: ToolContext,
  expectedRev: number | undefined,
  operation: (rev: number) => Promise<T>
): Promise<{ result: T; retried: boolean }> {
  let rev = expectedRev;
  if (rev === undefined) rev = (await ctx.admin.getPricing()).rev;
  try {
    return { result: await operation(rev), retried: false };
  } catch (error) {
    if (expectedRev !== undefined || !(error instanceof AdminApiError) || error.status !== 409) {
      throw error;
    }
    const freshRev = (await ctx.admin.getPricing()).rev;
    return { result: await operation(freshRev), retried: true };
  }
}

function settingsSummary(settings: {
  min_markup_percent: number;
  fixed_fee_clp: number;
  stale_after_days: number;
}): string {
  return `Piso = ceil(costo × (1 + ${settings.min_markup_percent}%)) + $${settings.fixed_fee_clp} CLP; vigencia ${settings.stale_after_days} día(s).`;
}

export function registerPricingTools(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'pricing_audit',
    {
      title: 'Auditar precios y márgenes',
      description:
        'Lee la auditoría privada de precios: costo, piso, margen, descuento máximo, estado (bajo_costo, bajo_piso, riesgo_fin_promo, dato_vencido, sin_mapeo, no_comparable, ok) y advertencias. Filtra por estado o categoría.',
      inputSchema: pricingAuditInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof pricingAuditInput>): Promise<ToolTextResult> => {
      const result = await ctx.admin.getPricingAudit(args);
      const { summary } = result;
      return jsonResult(
        {
          rev: result.rev,
          generated_at: result.generated_at,
          settings: result.settings,
          stats: summary,
          items: result.items,
          total_filtered: result.total_filtered,
        },
        `${summary.total} producto(s): ${summary.by_state.bajo_costo} bajo costo, ${summary.by_state.bajo_piso} bajo piso, ${summary.by_state.riesgo_fin_promo} riesgo fin promo; margen promedio ${summary.average_margin ?? 'n/d'} CLP.`
      );
    })
  );

  server.registerTool(
    'pricing_coverage',
    {
      title: 'Cobertura de precios',
      description:
        'Resume cobertura de costo y mapeo sobre productos activos: con costo, mapeados, comparables, frescos/vencidos, estados y margen promedio.',
      inputSchema: pricingCoverageInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(async (): Promise<ToolTextResult> => {
      const result = await ctx.admin.getPricingCoverage();
      const { summary } = result;
      return jsonResult(
        {
          rev: result.rev,
          generated_at: result.generated_at,
          stats: summary,
          active_products: result.active_products,
          total_catalog: result.total_catalog,
        },
        `Cobertura ${summary.with_cost}/${result.active_products} activos con costo; ${summary.mapped} mapeados, ${summary.stale} vencidos; margen promedio ${summary.average_margin ?? 'n/d'} CLP.`
      );
    })
  );

  server.registerTool(
    'pricing_product',
    {
      title: 'Detalle de precio de un producto',
      description:
        'Devuelve el catálogo, la entrada privada de costos/competencia, la evaluación de margen/oferta y las ofertas del producto.',
      inputSchema: pricingProductInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    guarded(
      async ({ product_id }: z.infer<typeof pricingProductInput>): Promise<ToolTextResult> => {
        const detail = await ctx.admin.getPricingProduct(product_id);
        const { evaluation } = detail;
        return jsonResult(
          detail as unknown as Record<string, unknown>,
          `${detail.product.name}: estado ${evaluation.state}, precio efectivo ${evaluation.effective_price} CLP, costo ${evaluation.cost ?? 'n/d'}, piso ${evaluation.floor ?? 'n/d'}, margen ${evaluation.margin ?? 'n/d'}.`
        );
      }
    )
  );

  server.registerTool(
    'pricing_map',
    {
      title: 'Mapear competencia/transcribir precio',
      description:
        'Guarda o actualiza el mapeo privado de un producto (competidor, precio regular/promo y fin de promo, además de costo/pack si se indican). Si se omite competitor_source se asume manual. Omite expected_rev para leer la revisión actual y reintentar una vez ante 409.',
      inputSchema: pricingMapInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof pricingMapInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      if (!hasPricingFields(args)) {
        throw new EbanoError(
          'VALIDATION_ERROR',
          'Indica al menos un campo de competencia o costo para mapear.'
        );
      }
      const { expected_rev, ...input } = args;
      const { result, retried } = await withPricingRev(ctx, expected_rev, (rev) =>
        ctx.admin.mapPricingProduct(rev, input as PricingMappingInput)
      );
      return jsonResult(
        {
          rev: result.rev,
          product: result.product,
          retried,
        },
        `Mapeo guardado para ${result.product?.product_id ?? input.product_id} (rev ${result.rev})${retried ? ' tras conflicto' : ''}.`
      );
    })
  );

  server.registerTool(
    'pricing_record',
    {
      title: 'Registrar costo o datos de precio',
      description:
        'Registra costo manual/puesto en tienda, pack/unidad y/o campos de competencia sin forzar competitor_source. Útil para costos manuales de productos no-Líder. Omite expected_rev para reintentar una vez ante 409.',
      inputSchema: pricingRecordInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof pricingRecordInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      if (!hasPricingFields(args)) {
        throw new EbanoError(
          'VALIDATION_ERROR',
          'Indica al menos un campo de costo o competencia para registrar.'
        );
      }
      const { expected_rev, ...input } = args;
      const { result, retried } = await withPricingRev(ctx, expected_rev, (rev) =>
        ctx.admin.recordPricingProduct(rev, input as PricingRecordInput)
      );
      return jsonResult(
        {
          rev: result.rev,
          product: result.product,
          retried,
        },
        `Precio registrado para ${result.product?.product_id ?? input.product_id} (rev ${result.rev})${retried ? ' tras conflicto' : ''}.`
      );
    })
  );

  server.registerTool(
    'pricing_unmap',
    {
      title: 'Quitar mapeo de competencia',
      description:
        'Elimina los campos de competencia/promo de un producto mapeado y conserva su costo manual. Omite expected_rev para leer la revisión actual y reintentar una vez ante 409.',
      inputSchema: pricingUnmapInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof pricingUnmapInput>): Promise<ToolTextResult> => {
      requireWrites(ctx);
      const { product_id, expected_rev } = args;
      const { result, retried } = await withPricingRev(ctx, expected_rev, (rev) =>
        ctx.admin.unmapPricingProduct(rev, product_id)
      );
      return jsonResult(
        { rev: result.rev, product: result.product, retried },
        `Mapeo de competencia eliminado para ${product_id} (rev ${result.rev})${retried ? ' tras conflicto' : ''}.`
      );
    })
  );

  server.registerTool(
    'pricing_settings',
    {
      title: 'Ajustes de fórmula de precios',
      description:
        'Lee (action=read, default) o actualiza (action=update) los ajustes privados: min_markup_percent (markup sobre costo), fixed_fee_clp y stale_after_days. La actualización exige EBANO_ALLOW_WRITES=1; si se indican campos se infiere update.',
      inputSchema: pricingSettingsInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    guarded(async (args: z.infer<typeof pricingSettingsInput>): Promise<ToolTextResult> => {
      const patch: PricingSettingsPatch = {};
      if (args.min_markup_percent !== undefined) {
        patch.min_markup_percent = args.min_markup_percent;
      }
      if (args.fixed_fee_clp !== undefined) patch.fixed_fee_clp = args.fixed_fee_clp;
      if (args.stale_after_days !== undefined) patch.stale_after_days = args.stale_after_days;
      const wantsUpdate = args.action === 'update' || Object.keys(patch).length > 0;
      if (!wantsUpdate) {
        const settings = await ctx.admin.getPricingSettings();
        return jsonResult(
          settings as unknown as Record<string, unknown>,
          settingsSummary(settings.settings)
        );
      }
      requireWrites(ctx);
      if (Object.keys(patch).length === 0) {
        throw new EbanoError(
          'VALIDATION_ERROR',
          'Indica al menos un ajuste (min_markup_percent, fixed_fee_clp o stale_after_days).'
        );
      }
      const { result, retried } = await withPricingRev(ctx, args.expected_rev, (rev) =>
        ctx.admin.updatePricingSettings(rev, patch)
      );
      return jsonResult(
        { rev: result.rev, settings: result.settings, retried },
        `${settingsSummary(result.settings)} (rev ${result.rev})${retried ? ' tras conflicto' : ''}.`
      );
    })
  );
}
