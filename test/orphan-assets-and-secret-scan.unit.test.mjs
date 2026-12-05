import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { scanContent } from '../tools/guardrails/secret-scan.mjs';

const require = createRequire(import.meta.url);
const { findOrphanAssets, normalizePath } = require('../tools/guardrails/orphan-assets.js');

describe('orphan-assets unit coverage', () => {
  it('normalizes paths stripping queries, hashes, and leading slashes', () => {
    expect(normalizePath('')).toBeNull();
    expect(normalizePath('/assets/images/web/logo.webp?v=1#top')).toBe(
      'assets/images/web/logo.webp'
    );
    expect(normalizePath('./assets\\images\\a.png')).toBe('assets/images/a.png');
  });

  it('detects referenced, allowed-orphan, unexpected-orphan, and stale-allowlist images', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orphan-unit-'));
    try {
      fs.mkdirSync(path.join(dir, 'assets', 'images', 'web'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'assets', 'images', 'variants', 'w200'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'src'), { recursive: true });

      fs.writeFileSync(path.join(dir, 'assets', 'images', 'web', 'used.webp'), 'x');
      fs.writeFileSync(path.join(dir, 'assets', 'images', 'web', 'allowed.png'), 'x');
      fs.writeFileSync(path.join(dir, 'assets', 'images', 'web', 'unexpected.jpg'), 'x');
      fs.writeFileSync(path.join(dir, 'assets', 'images', 'variants', 'w200', 'ignored.webp'), 'x');
      fs.writeFileSync(
        path.join(dir, 'data', 'product_data.json'),
        JSON.stringify({ products: [{ image_path: 'assets/images/web/used.webp' }] })
      );
      fs.writeFileSync(
        path.join(dir, 'src', 'page.html'),
        '<img src="/assets/images/web/used.webp">'
      );
      fs.writeFileSync(path.join(dir, 'service-worker.js'), '// no images');

      const allowlistPath = path.join(dir, 'allowlist.json');
      fs.writeFileSync(
        allowlistPath,
        JSON.stringify({
          ignoredDirectories: ['variants'],
          allowedOrphans: ['assets/images/web/allowed.png', 'assets/images/web/stale.png'],
        })
      );

      const res = findOrphanAssets({ repoRoot: dir, allowlistPath });
      expect(res.unexpectedOrphans).toEqual(['assets/images/web/unexpected.jpg']);
      expect(res.staleAllowedOrphans).toEqual(['assets/images/web/stale.png']);
      expect(res.orphanAssets).toContain('assets/images/web/allowed.png');
      expect(res.orphanAssets).not.toContain('assets/images/variants/w200/ignored.webp');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('secret-scan unit coverage', () => {
  it('flags private keys and generic secret assignments with line numbers', () => {
    const fakeHeader = ['-----BEGIN', 'RSA PRIVATE', 'KEY-----'].join(' ');
    const fakeAssign = ['const api_', 'key = "', '1234567890abcdef1234567890', '";'].join('');
    const sample = ['line1 safe', fakeHeader, fakeAssign].join('\n');
    const findings = scanContent(sample, 'sample.txt');
    expect(findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ filePath: 'sample.txt', line: 2, pattern: 'private-key' }),
        expect.objectContaining({
          filePath: 'sample.txt',
          line: 3,
          pattern: 'generic-secret-assignment',
        }),
      ])
    );
    expect(scanContent('just normal text\nno secrets here', 'clean.txt')).toEqual([]);
  });
});
