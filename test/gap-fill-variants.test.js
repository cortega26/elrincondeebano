import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { variantExists } from '../tools/utils/image-pipeline.mjs';

const require = createRequire(import.meta.url);
const { selectMissingVariantPairs } = require('../tools/gap-fill-image-variants.js');

test('selectMissingVariantPairs enumerates (width, extension) pairs, not widths', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-fill-pairs-'));
  try {
    const variantsRoot = path.join(tempRoot, 'variants');
    const imagePath = 'assets/images/bebidas/demo.webp';
    const relDir = path.join('images', 'bebidas');

    // w200: only WebP exists -> AVIF is still missing at this width.
    fs.mkdirSync(path.join(variantsRoot, 'w200', relDir), { recursive: true });
    fs.writeFileSync(path.join(variantsRoot, 'w200', relDir, 'demo.webp'), 'webp');

    // w320: neither extension exists -> both pairs are missing.
    // w400: both exist -> no pairs requested.
    fs.mkdirSync(path.join(variantsRoot, 'w400', relDir), { recursive: true });
    fs.writeFileSync(path.join(variantsRoot, 'w400', relDir, 'demo.webp'), 'webp');
    fs.writeFileSync(path.join(variantsRoot, 'w400', relDir, 'demo.avif'), 'avif');

    const pairs = selectMissingVariantPairs({
      variantsRoot,
      imagePath,
      widths: [200, 320, 400],
      extensions: ['webp', 'avif'],
      exists: variantExists,
    });

    expect(pairs).toEqual([
      { width: 200, ext: 'avif' },
      { width: 320, ext: 'webp' },
      { width: 320, ext: 'avif' },
    ]);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
