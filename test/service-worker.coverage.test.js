import { describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SW_PATH = path.join(process.cwd(), 'service-worker.js');
const { CACHE_CONFIG } = require(SW_PATH);

function createMockCaches() {
  const stores = new Map();
  const keyOf = (req) => (typeof req === 'string' ? req : req?.url || String(req));
  return {
    stores,
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        put: async (req, res) => store.set(keyOf(req), res),
        match: async (req) => store.get(keyOf(req)) || null,
        delete: async (req) => store.delete(keyOf(req)),
        keys: async () => Array.from(store.keys()),
      };
    },
    match: async (req) => {
      const k = keyOf(req);
      for (const store of stores.values()) {
        if (store.has(k)) return store.get(k);
      }
      return null;
    },
    keys: async () => Array.from(stores.keys()),
    delete: async (name) => stores.delete(name),
  };
}

function loadSw({ fetchImpl, cachesImpl, origin = 'https://example.com' }) {
  const events = new Map();
  const self = {
    location: { origin },
    addEventListener: (type, fn) => events.set(type, fn),
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  globalThis.__SW_RUNTIME_TEST__ = true;
  globalThis.self = self;
  globalThis.caches = cachesImpl;
  globalThis.fetch = fetchImpl;
  Object.defineProperty(globalThis, 'crypto', {
    value: { randomUUID: () => 'test-uuid' },
    configurable: true,
    writable: true,
  });
  delete require.cache[SW_PATH];
  require(SW_PATH);
  return {
    events,
    self,
    cleanup: () => {
      delete globalThis.__SW_RUNTIME_TEST__;
      delete globalThis.self;
      delete globalThis.caches;
      delete globalThis.fetch;
      delete require.cache[SW_PATH];
    },
  };
}

function dispatchFetch(events, request, extra = {}) {
  let promise = null;
  events.get('fetch')({
    request,
    respondWith: (p) => {
      promise = p;
    },
    ...extra,
  });
  return promise;
}

describe('service-worker fetch edge branches', () => {
  it('ignores non-GET, cross-origin, and bypassed requests', () => {
    const caches = createMockCaches();
    const { events, cleanup } = loadSw({ fetchImpl: vi.fn(), cachesImpl: caches });
    try {
      const req = (url, method = 'GET') => ({ url, method, mode: 'cors', headers: new Headers() });
      expect(dispatchFetch(events, req('https://example.com/a', 'POST'))).toBeNull();
      expect(dispatchFetch(events, req('https://other.com/a'))).toBeNull();
      expect(dispatchFetch(events, req('https://example.com/admin/panel'))).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('returns 503 Offline when navigation fails with no cache or offline fallback', async () => {
    const caches = createMockCaches();
    const { events, cleanup } = loadSw({
      fetchImpl: async () => {
        throw new Error('offline');
      },
      cachesImpl: caches,
    });
    try {
      const res = await dispatchFetch(events, {
        url: 'https://example.com/missing',
        method: 'GET',
        mode: 'navigate',
        headers: new Headers(),
      });
      expect(res.status).toBe(503);
      expect(await res.text()).toBe('Offline');
    } finally {
      cleanup();
    }
  });
});

describe('service-worker skip-cache & product-data 504 paths', () => {
  it('handles skip-cache network success and 504 fallback for non-image auth requests', async () => {
    const caches = createMockCaches();
    const okSw = loadSw({
      fetchImpl: async () => new Response('secret-data', { status: 200 }),
      cachesImpl: caches,
    });
    try {
      const req = {
        url: 'https://example.com/api/me',
        method: 'GET',
        mode: 'cors',
        headers: new Headers({ authorization: 'Bearer x' }),
      };
      const res = await dispatchFetch(okSw.events, req);
      expect(await res.text()).toBe('secret-data');
    } finally {
      okSw.cleanup();
    }

    const failSw = loadSw({
      fetchImpl: async () => {
        throw new Error('down');
      },
      cachesImpl: caches,
    });
    try {
      const res = await dispatchFetch(failSw.events, {
        url: 'https://example.com/api/me',
        method: 'GET',
        mode: 'cors',
        headers: new Headers({ authorization: 'Bearer x' }),
      });
      expect(res.status).toBe(504);
    } finally {
      failSw.cleanup();
    }
  });

  it('returns 504 when product_data.json network fails without fresh cache', async () => {
    const caches = createMockCaches();
    const { events, cleanup } = loadSw({
      fetchImpl: async () => {
        throw new Error('offline');
      },
      cachesImpl: caches,
    });
    try {
      const res = await dispatchFetch(events, {
        url: 'https://example.com/data/product_data.json',
        method: 'GET',
        mode: 'cors',
        headers: new Headers(),
      });
      expect(res.status).toBe(504);
    } finally {
      cleanup();
    }
  });
});

describe('service-worker asset caching, revalidation & fallbacks', () => {
  it('revalidates fresh cached assets via waitUntil and caches fresh network misses', async () => {
    const caches = createMockCaches();
    const htmlCache = await caches.open(CACHE_CONFIG.prefixes.html);
    const htmlUrl = 'https://example.com/pages/info.html';
    await htmlCache.put(
      htmlUrl,
      new Response('cached-html', {
        status: 200,
        headers: {
          'sw-timestamp': String(Date.now() - CACHE_CONFIG.revalidation.interval - 1000),
          'cache-type': 'html',
        },
      })
    );
    const waitPromises = [];
    const { events, cleanup } = loadSw({
      fetchImpl: async () => new Response('fresh-network', { status: 200 }),
      cachesImpl: caches,
    });
    try {
      const res = await dispatchFetch(
        events,
        { url: htmlUrl, method: 'GET', mode: 'cors', headers: new Headers() },
        { waitUntil: (p) => waitPromises.push(p) }
      );
      expect(await res.text()).toBe('cached-html');
      await Promise.all(waitPromises);
      expect(await (await htmlCache.match(htmlUrl)).text()).toBe('fresh-network');

      const missRes = await dispatchFetch(events, {
        url: 'https://example.com/dynamic/file.json',
        method: 'GET',
        mode: 'cors',
        headers: new Headers(),
      });
      expect(await missRes.text()).toBe('fresh-network');
    } finally {
      cleanup();
    }
  });

  it('falls back to network placeholder for failed images and 504 for non-images', async () => {
    const caches = createMockCaches();
    const { events, cleanup } = loadSw({
      fetchImpl: async (input) => {
        const u = typeof input === 'string' ? input : input.url;
        if (u.includes('placeholder.svg')) return new Response('<svg/>', { status: 200 });
        throw new Error('offline');
      },
      cachesImpl: caches,
    });
    try {
      const imgRes = await dispatchFetch(events, {
        url: 'https://example.com/assets/images/missing.webp',
        method: 'GET',
        mode: 'cors',
        destination: 'image',
        headers: new Headers({ accept: 'image/webp' }),
      });
      expect(await imgRes.text()).toBe('<svg/>');

      const txtRes = await dispatchFetch(events, {
        url: 'https://example.com/data/other.json',
        method: 'GET',
        mode: 'cors',
        headers: new Headers(),
      });
      expect(txtRes.status).toBe(504);
    } finally {
      cleanup();
    }
  });
});

describe('service-worker install/activate/message error paths', () => {
  it('handles install/activate errors and legacy message without ports', async () => {
    const caches = createMockCaches();
    caches.keys = async () => {
      throw new Error('keys failed');
    };
    const { events, cleanup } = loadSw({
      fetchImpl: async () => {
        throw new Error('fetch failed');
      },
      cachesImpl: caches,
    });
    try {
      let p;
      events.get('install')({ waitUntil: (x) => (p = x) });
      await p;
      events.get('activate')({ waitUntil: (x) => (p = x) });
      await p;
      events.get('message')({ data: { type: 'INVALIDATE_PRODUCT_CACHE' } });
      await new Promise((r) => setTimeout(r, 0));
    } finally {
      cleanup();
    }
  });
});
