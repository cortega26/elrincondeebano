const assert = require('node:assert');
const path = require('node:path');

const SERVICE_WORKER_PATH = path.join(__dirname, '..', 'service-worker.js');
const { CACHE_CONFIG, shouldSkipCache, addTimestamp } = require(SERVICE_WORKER_PATH);

const createTimestampedResponse = (body, { status = 200, type = 'static', headers = {} } = {}) =>
  new Response(body, {
    status,
    headers: {
      ...headers,
      'sw-timestamp': Date.now().toString(),
      'cache-type': type,
    },
  });

const normalizeCacheKey = (req) => {
  if (!req) return '';
  if (typeof req === 'string') return req;
  if (typeof req.url === 'string') return req.url;
  return String(req);
};

const createCachesMock = () => {
  const stores = new Map();

  const open = async (name) => {
    if (!stores.has(name)) {
      stores.set(name, new Map());
    }
    const cacheStore = stores.get(name);
    return {
      put: async (req, res) => {
        cacheStore.set(normalizeCacheKey(req), res);
      },
      match: async (req) => cacheStore.get(normalizeCacheKey(req)) || null,
      delete: async (req) => cacheStore.delete(normalizeCacheKey(req)),
      keys: async () => Array.from(cacheStore.keys()),
    };
  };

  const match = async (req) => {
    const key = normalizeCacheKey(req);
    for (const cacheStore of stores.values()) {
      if (cacheStore.has(key)) {
        return cacheStore.get(key);
      }
    }
    return null;
  };

  const keys = async () => Array.from(stores.keys());
  const deleteCache = async (name) => stores.delete(name);

  return {
    stores,
    open,
    match,
    keys,
    delete: deleteCache,
  };
};

const loadServiceWorkerRuntime = ({ fetchImpl, cachesImpl, origin = 'https://example.com' }) => {
  const events = new Map();
  const self = {
    location: { origin },
    addEventListener: (type, handler) => {
      events.set(type, handler);
    },
    skipWaiting: () => {
      self.__skipWaitingCalled = true;
    },
    clients: {
      claim: () => {
        self.__claimed = true;
      },
    },
  };

  global.__SW_RUNTIME_TEST__ = true;
  global.self = self;
  global.caches = cachesImpl;
  global.fetch = fetchImpl;
  Object.defineProperty(global, 'crypto', {
    value: { randomUUID: () => 'uuid-1' },
    configurable: true,
    writable: true,
  });

  delete require.cache[SERVICE_WORKER_PATH];
  require(SERVICE_WORKER_PATH);

  const cleanup = () => {
    delete global.__SW_RUNTIME_TEST__;
    delete global.self;
    delete global.caches;
    delete global.fetch;
    delete global.crypto;
    delete require.cache[SERVICE_WORKER_PATH];
  };

  return { events, self, cleanup };
};

test('versioned JavaScript and CSS bypass SW caches without bypassing catalog images', () => {
  const request = { headers: new Headers() };
  for (const extension of ['js', 'mjs', 'css']) {
    assert.strictEqual(
      shouldSkipCache(request, new URL(`https://example.com/_astro/site.hash.${extension}`)),
      true,
      `SW must never serve stale ${extension} from its 24h cache`
    );
  }
  assert.strictEqual(
    shouldSkipCache(request, new URL('https://example.com/_astro/image.hash.webp')),
    false,
    'Cacheable images preserve the offline fallback'
  );
});

test('service worker install caches static assets and manifest files', async () => {
  const fetchCalls = [];
  const caches = createCachesMock();
  const fetchImpl = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    fetchCalls.push(url);
    return new Response('ok', { status: 200 });
  };

  const { events, cleanup } = loadServiceWorkerRuntime({ fetchImpl, cachesImpl: caches });
  const installHandler = events.get('install');
  let installPromise;
  installHandler({
    waitUntil: (promise) => {
      installPromise = promise;
    },
  });

  await installPromise;
  cleanup();

  assert.ok(caches.stores.has(CACHE_CONFIG.prefixes.static));
  const staticCache = caches.stores.get(CACHE_CONFIG.prefixes.static);
  assert.ok(staticCache.size > 0);
  assert.ok(!fetchCalls.includes('/asset-manifest.json'));
  assert.ok(
    !CACHE_CONFIG.staticAssets.includes('/assets/images/web/icon-512.png'),
    'icon-512.png stays out of the SW precache (manifest/install prompt only)'
  );
  assert.ok(!fetchCalls.includes('/assets/images/web/icon-512.png'));
  assert.ok(CACHE_CONFIG.staticAssets.includes('/assets/images/web/icon-192.png'));
  assert.ok(fetchCalls.includes('/assets/images/web/icon-192.png'));
});

test('service worker activation removes stale caches', async () => {
  const caches = createCachesMock();
  await caches.open(CACHE_CONFIG.prefixes.static);
  await caches.open('legacy-cache');

  const { events, self, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => new Response('ok', { status: 200 }),
    cachesImpl: caches,
  });

  const activateHandler = events.get('activate');
  let activatePromise;
  activateHandler({
    waitUntil: (promise) => {
      activatePromise = promise;
    },
  });

  await activatePromise;
  assert.ok(caches.stores.has(CACHE_CONFIG.prefixes.static));
  assert.ok(!caches.stores.has('legacy-cache'));
  assert.strictEqual(self.__claimed, true);
  cleanup();
});

test('service worker fetch handles navigation fallback from cache', async () => {
  const caches = createCachesMock();
  const staticCache = await caches.open(CACHE_CONFIG.prefixes.static);
  await staticCache.put('/index.html', new Response('cached-home', { status: 200 }));
  await staticCache.put('/pages/offline.html', new Response('offline-page', { status: 200 }));

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    cachesImpl: caches,
  });

  const fetchHandler = events.get('fetch');
  let responsePromise;
  fetchHandler({
    request: {
      url: 'https://example.com/page',
      method: 'GET',
      mode: 'navigate',
      headers: new Headers(),
    },
    respondWith: (promise) => {
      responsePromise = promise;
    },
  });

  const response = await responsePromise;
  assert.strictEqual(await response.text(), 'offline-page');
  cleanup();
});

test('navigation fallback keeps cached-home compatibility when only /index.html exists', async () => {
  const caches = createCachesMock();
  const staticCache = await caches.open(CACHE_CONFIG.prefixes.static);
  await staticCache.put('/index.html', new Response('cached-home', { status: 200 }));

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    cachesImpl: caches,
  });

  const fetchHandler = events.get('fetch');
  let responsePromise;
  fetchHandler({
    request: {
      url: 'https://example.com/page',
      method: 'GET',
      mode: 'navigate',
      headers: new Headers(),
    },
    respondWith: (promise) => {
      responsePromise = promise;
    },
  });

  assert.strictEqual(await (await responsePromise).text(), 'cached-home');
  cleanup();
});

test('successful navigations with different query strings share one path-keyed cache entry (plan 294)', async () => {
  const caches = createCachesMock();

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => new Response('fresh-html', { status: 200 }),
    cachesImpl: caches,
  });

  const fetchHandler = events.get('fetch');
  const navigate = async (url) => {
    let responsePromise;
    fetchHandler({
      request: { url, method: 'GET', mode: 'navigate', headers: new Headers() },
      respondWith: (promise) => {
        responsePromise = promise;
      },
    });
    return responsePromise;
  };

  await navigate('https://example.com/buscar/?q=a');
  await navigate('https://example.com/buscar/?q=b');

  const htmlCache = caches.stores.get(CACHE_CONFIG.prefixes.html);
  assert.ok(htmlCache, 'expected the HTML cache to exist');
  assert.strictEqual(htmlCache.size, 1);
  assert.deepStrictEqual([...htmlCache.keys()], ['https://example.com/buscar/']);
  cleanup();
});

test('offline navigation reuses the path-keyed entry for a new query string (plan 294)', async () => {
  const caches = createCachesMock();
  const htmlCache = await caches.open(CACHE_CONFIG.prefixes.html);
  await htmlCache.put(
    'https://example.com/buscar/',
    createTimestampedResponse('cached-search', { type: 'html' })
  );

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    cachesImpl: caches,
  });

  const fetchHandler = events.get('fetch');
  let responsePromise;
  fetchHandler({
    request: {
      url: 'https://example.com/buscar/?q=c',
      method: 'GET',
      mode: 'navigate',
      headers: new Headers(),
    },
    respondWith: (promise) => {
      responsePromise = promise;
    },
  });

  assert.strictEqual(await (await responsePromise).text(), 'cached-search');
  cleanup();
});

test('service worker fetch bypasses cache and serves image fallback', async () => {
  const caches = createCachesMock();
  const staticCache = await caches.open(CACHE_CONFIG.prefixes.static);
  await staticCache.put(
    '/assets/images/web/placeholder.svg',
    new Response('placeholder', { status: 200 })
  );

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => {
      throw new Error('network down');
    },
    cachesImpl: caches,
  });

  const fetchHandler = events.get('fetch');
  let responsePromise;
  fetchHandler({
    request: {
      url: 'https://example.com/secure.png',
      method: 'GET',
      mode: 'cors',
      destination: 'image',
      headers: new Headers({ accept: 'image/png', authorization: 'Bearer token' }),
    },
    respondWith: (promise) => {
      responsePromise = promise;
    },
  });

  const response = await responsePromise;
  assert.strictEqual(await response.text(), 'placeholder');
  cleanup();
});

test('service worker returns cached response when network fails', async () => {
  const caches = createCachesMock();
  const staticCache = await caches.open(CACHE_CONFIG.prefixes.static);
  const requestUrl = 'https://example.com/assets/images/web/logo.webp';
  await staticCache.put(requestUrl, createTimestampedResponse('cached-css', { type: 'static' }));

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    cachesImpl: caches,
  });

  const fetchHandler = events.get('fetch');
  let responsePromise;
  fetchHandler({
    request: {
      url: requestUrl,
      method: 'GET',
      mode: 'cors',
      headers: new Headers(),
    },
    respondWith: (promise) => {
      responsePromise = promise;
    },
  });

  const response = await responsePromise;
  assert.strictEqual(await response.text(), 'cached-css');
  cleanup();
});

test('service worker message handler supports skip waiting and cache invalidation', async () => {
  const caches = createCachesMock();
  const productsCache = await caches.open(CACHE_CONFIG.prefixes.products);
  await productsCache.put(
    '/data/product_data.json',
    createTimestampedResponse('data', { type: 'products' })
  );

  const { events, self, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => new Response('ok', { status: 200 }),
    cachesImpl: caches,
  });

  const messageHandler = events.get('message');
  messageHandler({ data: { type: 'SKIP_WAITING' } });
  assert.strictEqual(self.__skipWaitingCalled, true);

  const port = { messages: [], postMessage: (msg) => port.messages.push(msg) };
  messageHandler({ data: { type: 'INVALIDATE_PRODUCT_CACHE' }, ports: [port] });

  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(port.messages[0].success, true);
  assert.strictEqual((await productsCache.keys()).length, 0);
  cleanup();
});

test('INVALIDATE_ALL_CACHES preserves the install-seeded static shell and deletes the other namespaces', async () => {
  const caches = createCachesMock();
  const { static: staticPrefix, html, dynamic, products } = CACHE_CONFIG.prefixes;
  for (const name of [staticPrefix, html, dynamic, products, 'unrelated-cache']) {
    const cache = await caches.open(name);
    await cache.put('/seed', new Response('seed', { status: 200 }));
  }

  const { events, cleanup } = loadServiceWorkerRuntime({
    fetchImpl: async () => new Response('ok', { status: 200 }),
    cachesImpl: caches,
  });

  const messageHandler = events.get('message');
  const port = { messages: [], postMessage: (msg) => port.messages.push(msg) };
  messageHandler({ data: { type: 'INVALIDATE_ALL_CACHES' }, ports: [port] });

  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.strictEqual(port.messages[0].success, true);
  assert.ok(
    caches.stores.has(staticPrefix),
    'static shell (install-seeded) must survive full invalidation'
  );
  assert.ok(caches.stores.get(staticPrefix).size > 0, 'static shell entries must survive too');
  for (const name of [html, dynamic, products]) {
    assert.ok(!caches.stores.has(name), `${name} must be deleted by full invalidation`);
  }
  assert.ok(caches.stores.has('unrelated-cache'), 'unknown caches must stay untouched');
  cleanup();
});

test('addTimestamp streams the cloned body and preserves status and headers', async () => {
  const originalBlob = Response.prototype.blob;
  let blobCalls = 0;
  Response.prototype.blob = () => {
    blobCalls += 1;
    throw new Error('addTimestamp must not buffer through response.blob()');
  };

  try {
    const source = new Response('streamed-payload', {
      status: 201,
      statusText: 'Created',
      headers: { 'content-type': 'text/plain' },
    });

    const stamped = await addTimestamp(source.clone(), 'html');

    assert.ok(stamped.body instanceof ReadableStream, 'stamped response carries a body stream');
    assert.strictEqual(stamped.status, 201);
    assert.strictEqual(stamped.statusText, 'Created');
    assert.strictEqual(stamped.headers.get('content-type'), 'text/plain');
    assert.ok(stamped.headers.get('sw-timestamp'), 'freshness header must be appended');
    assert.strictEqual(stamped.headers.get('cache-type'), 'html');
    assert.strictEqual(await stamped.text(), 'streamed-payload');
    assert.strictEqual(await source.text(), 'streamed-payload');
  } finally {
    Response.prototype.blob = originalBlob;
  }

  assert.strictEqual(blobCalls, 0, 'blob() must not be called by addTimestamp');
});
