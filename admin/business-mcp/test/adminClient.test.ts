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
});
