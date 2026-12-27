import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { PricingRepository } from '../repositories/pricingRepository.ts';
import { PricingService, type PricingFailure } from '../services/pricingService.ts';
import type { Repositories } from './helpers.ts';
import type { ProductService } from '../../domain/products/productService.ts';
import type { PricingSettingsInput } from '../../shared/schemas/pricing.ts';
import { PRICING_STATES, type PricingState } from '../../shared/pricing-math.ts';
import { exportPricingCsv } from '../../shared/pricing-csv.ts';

// Plan 296 Fase 2: datos privados de precios. Al operador solo le corresponde
// saber que el documento no se pudo leer; nunca se filtran rutas ni zod.
const PRICING_UNREADABLE_BODY = {
  error: { code: 'PRICING_UNREADABLE', message: 'No se pudo leer el documento de precios' },
} as const;

const SETTINGS_KEYS = ['min_markup_percent', 'fixed_fee_clp', 'stale_after_days'] as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseExpectedRev(
  body: Record<string, unknown>
): { ok: true; value: number } | { ok: false } {
  const raw = body.expected_rev;
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0
    ? { ok: true, value: raw }
    : { ok: false };
}

function parseProductId(
  body: Record<string, unknown>
): { ok: true; value: string } | { ok: false } {
  const raw = body.product_id;
  return typeof raw === 'string' && raw.trim().length > 0
    ? { ok: true, value: raw.trim() }
    : { ok: false };
}

function badRequest(reply: FastifyReply, message: string): FastifyReply {
  return reply.status(400).send({ error: { code: 'BAD_REQUEST', message } });
}

function sendFailure(reply: FastifyReply, failure: PricingFailure): FastifyReply {
  return reply.status(failure.statusCode).send({
    error: {
      code: failure.code,
      message: failure.message,
      ...(failure.doc ? { details: { current_rev: failure.doc.rev } } : {}),
    },
  });
}

async function guarded<T>(
  request: FastifyRequest,
  reply: FastifyReply,
  handler: () => T | Promise<T>
): Promise<unknown> {
  try {
    return await handler();
  } catch (err) {
    request.log.error({ err }, 'pricing route failed');
    return reply.status(500).send(PRICING_UNREADABLE_BODY);
  }
}

function settingsPatchFrom(body: Record<string, unknown>): PricingSettingsInput {
  const patch: Record<string, unknown> = {};
  for (const key of SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined) {
      patch[key] = body[key];
    }
  }
  return patch as PricingSettingsInput;
}

export async function pricingRoutes(
  app: FastifyInstance,
  repoRoot: string,
  repos: Repositories,
  productService: ProductService
): Promise<void> {
  const repository = new PricingRepository(repoRoot);
  const service = new PricingService(repository, repos, productService);

  // Datos privados (costos/márgenes): nunca cachear en proxies ni navegador.
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  app.get('/pricing', async (request, reply) => guarded(request, reply, () => service.read()));

  app.get('/pricing/audit', async (request, reply) =>
    guarded(request, reply, () => {
      const query = asRecord(request.query);
      const stateRaw = typeof query.state === 'string' && query.state ? query.state : undefined;
      if (stateRaw && !PRICING_STATES.includes(stateRaw as PricingState)) {
        return badRequest(reply, `state inválido "${stateRaw}"`);
      }
      let limit: number | undefined;
      if (query.limit !== undefined) {
        const parsed = Number(query.limit);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 500) {
          return badRequest(reply, 'limit debe ser un entero entre 1 y 500');
        }
        limit = parsed;
      }
      const category =
        typeof query.category === 'string' && query.category.trim()
          ? query.category.trim()
          : undefined;
      const includeArchived = query.include_archived === 'true' || query.include_archived === '1';
      return service.audit({
        ...(stateRaw ? { state: stateRaw as PricingState } : {}),
        ...(category ? { category } : {}),
        ...(limit !== undefined ? { limit } : {}),
        includeArchived,
      });
    })
  );

  app.get('/pricing/coverage', async (request, reply) =>
    guarded(request, reply, () => service.coverage())
  );

  app.get('/pricing/products/:id', async (request, reply) =>
    guarded(request, reply, () => {
      const { id } = request.params as { id: string };
      const detail = service.productDetail(id);
      if (!detail.ok) return sendFailure(reply, detail);
      const { ok: _ok, ...body } = detail;
      return body;
    })
  );

  app.get('/pricing/settings', async (request, reply) =>
    guarded(request, reply, () => {
      const doc = service.read();
      return { rev: doc.rev, settings: doc.settings };
    })
  );

  app.put('/pricing/settings', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const result = await service.updateSettings(rev.value, settingsPatchFrom(body));
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, settings: result.doc.settings };
    })
  );

  app.post('/pricing/map', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const productId = parseProductId(body);
      if (!productId.ok) return badRequest(reply, 'product_id es obligatorio');
      const result = await service.mapProduct(rev.value, { ...body, product_id: productId.value });
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, product: result.product };
    })
  );

  app.post('/pricing/record', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const productId = parseProductId(body);
      if (!productId.ok) return badRequest(reply, 'product_id es obligatorio');
      const result = await service.recordProduct(rev.value, {
        ...body,
        product_id: productId.value,
      });
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, product: result.product };
    })
  );

  app.post('/pricing/unmap', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const productId = parseProductId(body);
      if (!productId.ok) return badRequest(reply, 'product_id es obligatorio');
      const result = await service.unmapProduct(rev.value, productId.value);
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, product: result.product };
    })
  );

  app.post('/pricing/import', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      if (typeof body.csv !== 'string' || body.csv.trim() === '') {
        return badRequest(reply, 'csv debe ser un texto CSV no vacío');
      }
      if (body.replace !== undefined && typeof body.replace !== 'boolean') {
        return badRequest(reply, 'replace debe ser booleano');
      }
      const result = await service.importCsv(rev.value, body.csv, body.replace === true);
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, imported: result.imported };
    })
  );

  app.get('/pricing/export.csv', async (request, reply) =>
    guarded(request, reply, () => {
      const csv = exportPricingCsv(service.read());
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', 'attachment; filename="pricing-export.csv"');
      return csv;
    })
  );

  app.get('/pricing/offers', async (request, reply) =>
    guarded(request, reply, () => service.getOffers())
  );

  app.post('/pricing/offers', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const productId = parseProductId(body);
      if (!productId.ok) return badRequest(reply, 'product_id es obligatorio');
      if (typeof body.discount !== 'number') {
        return badRequest(reply, 'discount debe ser un entero CLP');
      }
      if (
        body.expires_at !== undefined &&
        body.expires_at !== null &&
        typeof body.expires_at !== 'string'
      ) {
        return badRequest(reply, 'expires_at debe ser una fecha ISO o null');
      }
      const result = await service.applyOffer(rev.value, {
        product_id: productId.value,
        discount: body.discount,
        ...(typeof body.expires_at === 'string' ? { expires_at: body.expires_at } : {}),
        ...(body.expires_at === null ? { expires_at: null } : {}),
      });
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, offer: result.offer };
    })
  );

  app.post('/pricing/offers/reconcile', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const result = await service.reconcileOffers(rev.value);
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, offers: result.doc.offers };
    })
  );

  app.post('/pricing/offers/:id/revert', async (request, reply) =>
    guarded(request, reply, async () => {
      const body = asRecord(request.body);
      const rev = parseExpectedRev(body);
      if (!rev.ok) return badRequest(reply, 'Se esperaba { expected_rev } (entero >= 0)');
      const { id } = request.params as { id: string };
      const result = await service.revertOffer(rev.value, id);
      if (!result.ok) return sendFailure(reply, result);
      return { rev: result.doc.rev, offer: result.offer };
    })
  );
}
