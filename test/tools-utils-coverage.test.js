const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const constants = require('../tools/utils/constants.js');

function loadFreshDeterministicTime(envPatch) {
  const prev = {
    BUILD_TIMESTAMP: process.env.BUILD_TIMESTAMP,
    SOURCE_DATE_EPOCH: process.env.SOURCE_DATE_EPOCH,
  };
  const modPath = require.resolve('../tools/utils/deterministic-time.js');
  delete require.cache[modPath];
  try {
    if (envPatch.BUILD_TIMESTAMP === undefined) delete process.env.BUILD_TIMESTAMP;
    else process.env.BUILD_TIMESTAMP = envPatch.BUILD_TIMESTAMP;
    if (envPatch.SOURCE_DATE_EPOCH === undefined) delete process.env.SOURCE_DATE_EPOCH;
    else process.env.SOURCE_DATE_EPOCH = envPatch.SOURCE_DATE_EPOCH;
    const mod = require('../tools/utils/deterministic-time.js');
    return {
      date: mod.getDeterministicDate(),
      iso: mod.getDeterministicTimestamp(),
      cachedIso: mod.getDeterministicTimestamp(),
    };
  } finally {
    delete require.cache[modPath];
    if (prev.BUILD_TIMESTAMP === undefined) delete process.env.BUILD_TIMESTAMP;
    else process.env.BUILD_TIMESTAMP = prev.BUILD_TIMESTAMP;
    if (prev.SOURCE_DATE_EPOCH === undefined) delete process.env.SOURCE_DATE_EPOCH;
    else process.env.SOURCE_DATE_EPOCH = prev.SOURCE_DATE_EPOCH;
  }
}

describe('tools/utils/deterministic-time.js', () => {
  test('uses valid BUILD_TIMESTAMP and caches result', () => {
    const res = loadFreshDeterministicTime({
      BUILD_TIMESTAMP: '2026-12-05T12:00:00.000Z',
    });
    assert.equal(res.iso, '2026-12-05T12:00:00.000Z');
    assert.equal(res.cachedIso, '2026-12-05T12:00:00.000Z');
  });

  test('falls back from invalid BUILD_TIMESTAMP to SOURCE_DATE_EPOCH (seconds and ms)', () => {
    const secs = loadFreshDeterministicTime({
      BUILD_TIMESTAMP: 'not-a-date',
      SOURCE_DATE_EPOCH: '1700000000',
    });
    assert.equal(secs.date.getTime(), 1700000000 * 1000);

    const ms = loadFreshDeterministicTime({
      SOURCE_DATE_EPOCH: '1700000000000',
    });
    assert.equal(ms.date.getTime(), 1700000000000);
  });

  test('falls back to epoch 0 when both env vars are missing or invalid', () => {
    const missing = loadFreshDeterministicTime({});
    assert.equal(missing.iso, '1970-01-01T00:00:00.000Z');

    const invalid = loadFreshDeterministicTime({ SOURCE_DATE_EPOCH: 'abc' });
    assert.equal(invalid.iso, '1970-01-01T00:00:00.000Z');
  });
});

describe('tools/utils/constants.js', () => {
  test('normalizes asset paths and derives AVIF companions', () => {
    assert.equal(constants.normalizeAssetPath(null), '');
    assert.equal(constants.normalizeAssetPath('  ///assets/images/a.png '), 'assets/images/a.png');

    assert.equal(constants.supportsAvifConversion(''), false);
    assert.equal(constants.supportsAvifConversion('assets/images/a.webp'), true);
    assert.equal(constants.supportsAvifConversion('assets/images/a.svg'), false);

    assert.equal(constants.deriveAvifPath(''), '');
    assert.equal(constants.deriveAvifPath('assets/images/a.svg'), '');
    assert.equal(constants.deriveAvifPath('assets/images/a.avif'), 'assets/images/a.avif');
    assert.equal(constants.deriveAvifPath('/assets/images/a.png'), 'assets/images/a.avif');
  });

  test('writes buffers/text/copies idempotently and computes sha256 + repo paths', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'const-utils-'));
    try {
      const binFile = path.join(tmp, 'nested', 'a.bin');
      const buf = Buffer.from('hello');
      assert.equal(constants.writeBufferIfChanged(binFile, buf), true);
      assert.equal(constants.writeBufferIfChanged(binFile, buf), false);
      assert.equal(constants.writeBufferIfChanged(binFile, Buffer.from('world')), true);

      const txtFile = path.join(tmp, 'nested', 'a.txt');
      assert.equal(constants.writeTextIfChanged(txtFile, 'uno'), true);
      assert.equal(constants.writeTextIfChanged(txtFile, 'uno'), false);
      assert.equal(constants.writeTextIfChanged(txtFile, 'dos'), true);

      const copyFile = path.join(tmp, 'copied', 'a.txt');
      assert.equal(constants.copyIfChanged(txtFile, copyFile), true);
      assert.equal(constants.copyIfChanged(txtFile, copyFile), false);

      assert.equal(constants.fileSha256(txtFile), constants.fileSha256(copyFile));
      assert.equal(constants.resolveRepoRoot(''), constants.REPO_ROOT);
      assert.equal(constants.resolveRepoRoot(tmp), path.resolve(tmp));
      assert.equal(
        constants.resolveFromRepo('data', 'product_data.json'),
        path.join(constants.REPO_ROOT, 'data', 'product_data.json')
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('astro-poc/scripts/postbuild-prune-unreferenced-images.mjs', () => {
  test('collects manifest/worker asset refs and prunes unreferenced nested images', async () => {
    const mod = await import('../astro-poc/scripts/postbuild-prune-unreferenced-images.mjs');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-img-'));
    try {
      fs.writeFileSync(
        path.join(tmp, 'app.webmanifest'),
        JSON.stringify({ icons: [{ src: '/assets/images/web/icon-192.png' }] }),
        'utf8'
      );
      fs.writeFileSync(
        path.join(tmp, 'service-worker.js'),
        "const ASSETS = ['/assets/images/web/logo.webp'];",
        'utf8'
      );
      const refs = mod.collectManifestAndWorkerReferencedAssets(fs.readFileSync, tmp);
      assert.equal(refs.has('assets/images/web/icon-192.png'), true);
      assert.equal(refs.has('assets/images/web/logo.webp'), true);

      const imagesRoot = path.join(tmp, 'assets', 'images');
      const webDir = path.join(imagesRoot, 'web');
      const nestedDir = path.join(imagesRoot, 'variants', 'w480');
      fs.mkdirSync(webDir, { recursive: true });
      fs.mkdirSync(nestedDir, { recursive: true });
      fs.writeFileSync(path.join(webDir, 'logo.webp'), 'keep-me');
      fs.writeFileSync(path.join(nestedDir, 'unused.avif'), 'drop-me-12345');

      const result = mod.pruneUnreferencedImages(imagesRoot, refs);
      assert.equal(result.removed, 1);
      assert.ok(result.freed > 0);
      assert.equal(fs.existsSync(path.join(webDir, 'logo.webp')), true);
      assert.equal(fs.existsSync(path.join(nestedDir, 'unused.avif')), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
