import assert from 'assert';
import {
  addTimestamp,
  isCacheFresh,
  isRevalidationDue,
  CACHE_CONFIG,
} from '../service-worker.js';

test('service worker utils', async () => {
  const resp = new Response('data');
  const stamped = await addTimestamp(resp.clone(), 'static');
  assert.ok(stamped.headers.get('sw-timestamp'), 'timestamp should be added');
  assert.strictEqual(stamped.headers.get('cache-type'), 'static');
  assert.strictEqual(isCacheFresh(stamped, 'static'), true, 'fresh response should be fresh');

  const headers = new Headers(stamped.headers);
  const past = Date.now() - 31 * 24 * 60 * 60 * 1000; // older than 30-day static cache duration
  headers.set('sw-timestamp', past.toString());
  const oldResp = new Response('old', { headers });
  assert.strictEqual(isCacheFresh(oldResp, 'static'), false, 'stale response should be stale');

  const originalNow = Date.now;
  const baseNow = 1.7e12;
  Date.now = () => baseNow;
  const productFresh = new Response('ok', {
    headers: {
      'sw-timestamp': String(baseNow - CACHE_CONFIG.duration.products + 1000),
    },
  });
  assert.strictEqual(isCacheFresh(productFresh, 'products'), true, 'product cache should be fresh');
  const productStale = new Response('ok', {
    headers: {
      'sw-timestamp': String(baseNow - CACHE_CONFIG.duration.products - 1000),
    },
  });
  assert.strictEqual(
    isCacheFresh(productStale, 'products'),
    false,
    'product cache should be stale'
  );

  const recent = new Response('ok', {
    headers: { 'sw-timestamp': String(baseNow - CACHE_CONFIG.revalidation.interval + 1000) },
  });
  assert.strictEqual(isRevalidationDue(recent), false, 'recent fresh asset should not revalidate');
  const due = new Response('ok', {
    headers: { 'sw-timestamp': String(baseNow - CACHE_CONFIG.revalidation.interval - 1000) },
  });
  assert.strictEqual(isRevalidationDue(due), true, 'old fresh asset should revalidate');
  const missingTimestamp = new Response('ok');
  assert.strictEqual(isRevalidationDue(missingTimestamp), true, 'unknown age should revalidate');
  Date.now = originalNow;
});
