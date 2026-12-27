import { describe, expect, it, vi } from 'vitest';

type FetchInput = Parameters<typeof fetch>[0];
import { AdminClient } from '../src/adminClient.js';
import { AdminApiError, EbanoError } from '../src/errors.js';

interface FetchCall {
  url: URL;
  init: RequestInit;
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...extraHeaders },
  });
}

function makeClient(fetchImpl: typeof fetch, overrides: { credential?: string } = {}): AdminClient {
  return new AdminClient(
    {
      adminUrl: 'http://127.0.0.1:3000',
      timeoutMs: 5_000,
      ...(overrides.credential ? { adminCredential: overrides.credential } : {}),
    },
    fetchImpl
  );
}

describe('AdminClient', () => {
  it('construye URLs bajo /api/v1 y serializa query', async () => {
    const calls: FetchCall[] = [];
    const fetchImpl = vi.fn(async (input: FetchInput, init?: RequestInit) => {
      calls.push({ url: new URL(String(input)), init: init ?? {} });
      return jsonResponse({ page: 2, limit: 10, total: 0, items: [] });
    }) as unknown as typeof fetch;

    const client = makeClient(fetchImpl);
    await client.listProducts({ archived: false, page: 2, limit: 10, q: 'toalla' });

    expect(calls).toHaveLength(1);
    expect(calls[0].url.origin).toBe('http://127.0.0.1:3000');
    expect(calls[0].url.pathname).toBe('/api/v1/products');
    expect(calls[0].url.searchParams.get('archived')).toBe('false');
    expect(calls[0].url.searchParams.get('page')).toBe('2');
    expect(calls[0].url.searchParams.get('q')).toBe('toalla');
    expect(calls[0].init.method).toBe('GET');
  });

  it('envía la credencial solo cuando está configurada', async () => {
    const headers: Array<Record<string, string>> = [];
    const fetchImpl = vi.fn(async (_input: FetchInput, init?: RequestInit) => {
      headers.push((init?.headers ?? {}) as Record<string, string>);
      return jsonResponse({ status: 'ok' });
    }) as unknown as typeof fetch;

    await makeClient(fetchImpl).health();
    await makeClient(fetchImpl, { credential: 'secreto' }).health();

    expect(headers[0]['x-admin-credential']).toBeUndefined();
    expect(headers[1]['x-admin-credential']).toBe('secreto');
  });

  it('envuelve create y update en CommandEnvelope', async () => {
    const bodies: unknown[] = [];
    const fetchImpl = vi.fn(async (_input: FetchInput, init?: RequestInit) => {
      bodies.push(init?.body ? JSON.parse(String(init.body)) : undefined);
      return jsonResponse({ command_id: 'cmd', status: 'applied', resulting_revision: 2 });
    }) as unknown as typeof fetch;

    const client = makeClient(fetchImpl);
    await client.createProduct({ name: 'Toalla', price: 2000, category: 'aseo' }, 'cmd-create');
    await client.updateProduct('p1', 3, { price: 2100 }, 'cmd-update');

    expect(bodies[0]).toMatchObject({
      command_id: 'cmd-create',
      payload: { name: 'Toalla', price: 2000, category: 'aseo' },
    });
    expect(bodies[1]).toMatchObject({
      command_id: 'cmd-update',
      base_revision: 3,
      payload: { price: 2100 },
    });
    expect((bodies[0] as { issued_at?: string }).issued_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('borra con base_revision en el body', async () => {
    const bodies: unknown[] = [];
    const fetchImpl = vi.fn(async (_input: FetchInput, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return jsonResponse({ status: 'purged', resulting_revision: 9 });
    }) as unknown as typeof fetch;

    const result = await makeClient(fetchImpl).deleteProduct('p1', 4);

    expect(bodies[0]).toEqual({ base_revision: 4 });
    expect(result.status).toBe('purged');
  });

  it('traduce el envelope de error del admin', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        { error: { code: 'STALE_REV', message: 'La revisión cambió', details: { current: 5 } } },
        409
      )
    ) as unknown as typeof fetch;

    const error = await makeClient(fetchImpl)
      .updateProduct('p1', 4, { price: 1 })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(AdminApiError);
    expect(error).toMatchObject({
      status: 409,
      adminCode: 'STALE_REV',
      message: 'La revisión cambió',
      details: { current: 5 },
    });
  });

  it('conserva x-request-id como request_id en los details del error', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        { error: { code: 'STALE_REV', message: 'La revisión cambió', details: { current: 5 } } },
        409,
        { 'x-request-id': 'req-abc-123' }
      )
    ) as unknown as typeof fetch;

    const error = await makeClient(fetchImpl)
      .updateProduct('p1', 4, { price: 1 })
      .catch((reason: unknown) => reason);

    expect(error).toMatchObject({
      status: 409,
      adminCode: 'STALE_REV',
      details: { current: 5, request_id: 'req-abc-123' },
    });
  });

  it('hace accionable un 403 de admin en modo read-only', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'Write operations are disabled in read-only mode',
          },
        },
        403
      )
    ) as unknown as typeof fetch;

    const error = await makeClient(fetchImpl)
      .publish({ push: false })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(AdminApiError);
    expect((error as Error).message).toContain('ADMIN_MODE=operator');
  });

  it('convierte un fallo de conexión en un error accionable', async () => {
    const fetchImpl = vi.fn(async () => {
      throw Object.assign(new Error('connect ECONNREFUSED'), { cause: { code: 'ECONNREFUSED' } });
    }) as unknown as typeof fetch;

    const error = await makeClient(fetchImpl)
      .health()
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(EbanoError);
    expect(error).toMatchObject({ code: 'ADMIN_UNAVAILABLE' });
    expect((error as Error).message).toContain('npm run admin:start');
  });

  it('informa timeout como admin no disponible', async () => {
    const fetchImpl = vi.fn(
      async (_input: FetchInput, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    ) as unknown as typeof fetch;

    const client = new AdminClient({ adminUrl: 'http://127.0.0.1:3000', timeoutMs: 1 }, fetchImpl);

    const error = await client.health().catch((reason: unknown) => reason);
    expect(error).toMatchObject({ code: 'ADMIN_UNAVAILABLE' });
    expect((error as Error).message).toContain('no respondió');
  });

  it('mantiene el timeout hasta consumir el body y falla si text() queda colgado', async () => {
    let aborted = false;
    const hangingResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers(),
      text: () => new Promise<string>(() => {}),
    } as unknown as Response;
    const fetchImpl = vi.fn(async (_input: FetchInput, init?: RequestInit) => {
      init?.signal?.addEventListener('abort', () => {
        aborted = true;
      });
      return hangingResponse;
    }) as unknown as typeof fetch;

    const client = new AdminClient({ adminUrl: 'http://127.0.0.1:3000', timeoutMs: 10 }, fetchImpl);
    const error = await client.health().catch((reason: unknown) => reason);

    expect(error).toMatchObject({ code: 'ADMIN_UNAVAILABLE' });
    expect((error as Error).message).toContain('no respondió');
    expect(aborted).toBe(true);
  });

  it('limpia el timer tras consumir el body de una respuesta exitosa', async () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const fetchImpl = vi.fn(async () => jsonResponse({ status: 'ok' })) as unknown as typeof fetch;

    await makeClient(fetchImpl).health();

    expect(clearSpy).toHaveBeenCalled();
  });

  function makeUploadFlow(options: { failUpload?: boolean; failedIntent?: boolean } = {}) {
    const calls: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
    const intents: Array<{
      id: string;
      type: string;
      status: string;
      target_path: string;
      errors: string[];
    }> = [];
    const fetchImpl = vi.fn(async (input: FetchInput, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      calls.push({ method, path: url.pathname, ...(body ? { body } : {}) });
      if (method === 'POST' && url.pathname === '/api/v1/media/upload') {
        if (options.failUpload) {
          return jsonResponse(
            {
              error: {
                code: 'CONTENT_MISMATCH',
                message: 'Declared content type image/png does not match the file content',
              },
            },
            415
          );
        }
        return jsonResponse(
          {
            status: 'staged',
            targetPath: body?.targetPath,
            content_type: body?.content_type,
            size: 4,
            staged_file: 'abc123.png',
            sha256: 'a'.repeat(64),
          },
          201
        );
      }
      if (method === 'GET' && url.pathname === '/api/v1/products/p1') {
        return jsonResponse({ id: 'p1', category: 'aseo', name: 'Toalla' });
      }
      if (method === 'POST' && url.pathname === '/api/v1/media/intents') {
        const target = String(body?.target_path ?? '');
        const file = target.split('/').pop() ?? 'imagen.png';
        const category = String(body?.category_key ?? 'aseo');
        const intent = {
          id: `intent-${intents.length + 1}`,
          type: String(body?.type),
          status: 'pending',
          target_path: `assets/images/${category}/${file}`,
          errors: [] as string[],
        };
        intents.push(intent);
        return jsonResponse(intent, 201);
      }
      const runMatch = url.pathname.match(/^\/api\/v1\/media\/intents\/([^/]+)\/run$/);
      if (method === 'POST' && runMatch) {
        const intent = intents.find((entry) => entry.id === runMatch[1]);
        if (intent) {
          intent.status = options.failedIntent ? 'failed' : 'succeeded';
          if (options.failedIntent) intent.errors = ['sharp boom'];
        }
        return jsonResponse({ status: 'started', intent_id: runMatch[1] });
      }
      if (method === 'GET' && url.pathname === '/api/v1/media') {
        return jsonResponse({ items: [], intents: intents.map((intent) => ({ ...intent })) });
      }
      const applyMatch = url.pathname.match(/^\/api\/v1\/media\/intents\/([^/]+)\/apply$/);
      if (method === 'POST' && applyMatch) {
        return jsonResponse({ status: 'applied', intent_id: applyMatch[1], promoted: 1 });
      }
      throw new Error(`unexpected request ${method} ${url.pathname}`);
    }) as unknown as typeof fetch;
    return { fetchImpl, calls, intents };
  }

  it('uploadMedia orquesta upload → variant → avif → apply y devuelve paths canónicos', async () => {
    const { fetchImpl, calls } = makeUploadFlow();
    const bytes = Buffer.from('png-bytes');

    const result = await makeClient(fetchImpl).uploadMedia({
      filename: 'Foto.PNG',
      bytes,
      categoryKey: 'aseo',
    });

    expect(result).toEqual({
      image_path: 'assets/images/aseo/Foto-480.webp',
      image_avif_path: 'assets/images/aseo/Foto.avif',
      content_type: 'image/png',
      size: 4,
      sha256: 'a'.repeat(64),
    });
    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/api/v1/media/upload',
      body: {
        data: bytes.toString('base64'),
        targetPath: 'assets/images/Foto.PNG',
        content_type: 'image/png',
      },
    });
    const intentCreates = calls.filter((call) => call.path === '/api/v1/media/intents');
    expect(intentCreates.map((call) => call.body)).toEqual([
      {
        type: 'variant',
        staged_file: 'abc123.png',
        target_path: 'assets/images/Foto.PNG',
        category_key: 'aseo',
      },
      {
        type: 'avif',
        staged_file: 'abc123.png',
        target_path: 'assets/images/Foto.PNG',
        category_key: 'aseo',
      },
    ]);
    expect(calls.some((call) => call.body?.product_id !== undefined)).toBe(false);
    expect(calls.map((call) => `${call.method} ${call.path}`)).toContain(
      'POST /api/v1/media/intents/intent-1/run'
    );
    expect(calls.map((call) => `${call.method} ${call.path}`)).toContain(
      'POST /api/v1/media/intents/intent-2/apply'
    );
  });

  it('uploadMedia deriva category_key desde product_id sin asociar el intent al producto', async () => {
    const { fetchImpl, calls } = makeUploadFlow();

    const result = await makeClient(fetchImpl).uploadMedia({
      filename: 'Foto.png',
      bytes: Buffer.from('png-bytes'),
      productId: 'p1',
    });

    expect(result.image_path).toBe('assets/images/aseo/Foto-480.webp');
    expect(calls.some((call) => call.method === 'GET' && call.path === '/api/v1/products/p1')).toBe(
      true
    );
    const intentCreates = calls.filter((call) => call.path === '/api/v1/media/intents');
    expect(intentCreates).toHaveLength(2);
    for (const call of intentCreates) {
      expect(call.body?.category_key).toBe('aseo');
      expect(call.body?.product_id).toBeUndefined();
    }
  });

  it('uploadMedia con AVIF ejecuta solo el intent avif y devuelve el mismo path', async () => {
    const { fetchImpl, calls } = makeUploadFlow();

    const result = await makeClient(fetchImpl).uploadMedia({
      filename: 'Foto.AVIF',
      bytes: Buffer.from('avif-bytes'),
      categoryKey: 'aseo',
    });

    expect(result).toMatchObject({
      image_path: 'assets/images/aseo/Foto.AVIF',
      image_avif_path: 'assets/images/aseo/Foto.AVIF',
      content_type: 'image/avif',
    });
    const intentCreates = calls.filter((call) => call.path === '/api/v1/media/intents');
    expect(intentCreates.map((call) => call.body?.type)).toEqual(['avif']);
  });

  it('uploadMedia propaga el error de contenido del admin sin reintentar', async () => {
    const { fetchImpl, calls } = makeUploadFlow({ failUpload: true });

    const error = await makeClient(fetchImpl)
      .uploadMedia({ filename: 'Foto.png', bytes: Buffer.from('x'), categoryKey: 'aseo' })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(AdminApiError);
    expect(error).toMatchObject({
      status: 415,
      adminCode: 'CONTENT_MISMATCH',
    });
    expect(calls).toHaveLength(1);
  });

  it('uploadMedia reporta JOB_FAILED cuando el intent de imagen falla', async () => {
    const { fetchImpl, calls } = makeUploadFlow({ failedIntent: true });

    const error = await makeClient(fetchImpl)
      .uploadMedia({ filename: 'Foto.png', bytes: Buffer.from('x'), categoryKey: 'aseo' })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(EbanoError);
    expect(error).toMatchObject({ code: 'JOB_FAILED', message: 'sharp boom' });
    expect(calls.some((call) => call.path.endsWith('/apply'))).toBe(false);
  });

  it('uploadMedia rechaza filename inválido o extensión no soportada antes de llamar al admin', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({})) as unknown as typeof fetch;

    await expect(
      makeClient(fetchImpl).uploadMedia({
        filename: '../x.png',
        bytes: Buffer.from('x'),
        categoryKey: 'aseo',
      })
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(
      makeClient(fetchImpl).uploadMedia({
        filename: 'x.gif',
        bytes: Buffer.from('x'),
        categoryKey: 'aseo',
      })
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('métodos de pricing hablan con /api/v1/pricing/* y envían expected_rev', async () => {
    const calls: Array<{ method: string; path: string; query: string; body: unknown }> = [];
    const fetchImpl = vi.fn(async (input: FetchInput, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({
        method: (init?.method ?? 'GET').toUpperCase(),
        path: url.pathname,
        query: url.search,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      if (url.pathname === '/api/v1/pricing/products/p1') {
        return jsonResponse({ rev: 1, product: {}, pricing: null, evaluation: {}, offers: [] });
      }
      if (url.pathname === '/api/v1/pricing/audit' || url.pathname === '/api/v1/pricing/coverage') {
        return jsonResponse({ rev: 1, summary: {}, items: [] });
      }
      if (url.pathname === '/api/v1/pricing/offers' && (init?.method ?? 'GET') === 'GET') {
        return jsonResponse({ rev: 1, offers: [], outbox: [] });
      }
      if (url.pathname.endsWith('/revert')) {
        return jsonResponse({ rev: 2, offer: {} });
      }
      return jsonResponse({ rev: 1, product: null, settings: {}, offer: {} });
    }) as unknown as typeof fetch;

    const client = makeClient(fetchImpl);
    await client.getPricing();
    await client.getPricingAudit({ state: 'bajo_piso', limit: 5 });
    await client.getPricingCoverage();
    await client.getPricingProduct('p1');
    await client.getPricingSettings();
    await client.updatePricingSettings(1, { min_markup_percent: 25 });
    await client.mapPricingProduct(1, {
      product_id: 'p1',
      competitor_source: 'manual',
      competitor_regular_price: 1500,
    });
    await client.recordPricingProduct(1, { product_id: 'p1', manual_cost: 800 });
    await client.unmapPricingProduct(1, 'p1');
    await client.getPricingOffers();
    await client.applyPricingOffer(1, {
      product_id: 'p1',
      discount: 200,
      expires_at: '2027-01-10T00:00:00.000Z',
    });
    await client.revertPricingOffer(2, 'offer-1');

    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /api/v1/pricing',
      'GET /api/v1/pricing/audit',
      'GET /api/v1/pricing/coverage',
      'GET /api/v1/pricing/products/p1',
      'GET /api/v1/pricing/settings',
      'PUT /api/v1/pricing/settings',
      'POST /api/v1/pricing/map',
      'POST /api/v1/pricing/record',
      'POST /api/v1/pricing/unmap',
      'GET /api/v1/pricing/offers',
      'POST /api/v1/pricing/offers',
      'POST /api/v1/pricing/offers/offer-1/revert',
    ]);
    expect(calls[1].query).toContain('state=bajo_piso');
    expect(calls[1].query).toContain('limit=5');
    expect(calls[5].body).toEqual({ expected_rev: 1, min_markup_percent: 25 });
    expect(calls[6].body).toEqual({
      expected_rev: 1,
      product_id: 'p1',
      competitor_source: 'manual',
      competitor_regular_price: 1500,
    });
    expect(calls[7].body).toEqual({ expected_rev: 1, product_id: 'p1', manual_cost: 800 });
    expect(calls[8].body).toEqual({ expected_rev: 1, product_id: 'p1' });
    expect(calls[10].body).toEqual({
      expected_rev: 1,
      product_id: 'p1',
      discount: 200,
      expires_at: '2027-01-10T00:00:00.000Z',
    });
    expect(calls[11].body).toEqual({ expected_rev: 2 });
  });
});
