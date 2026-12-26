import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { syncCategoryAssets } from '../tools/utils/category-og.mjs';

test('syncCategoryAssets reuses raster OG JPGs by signature and re-encodes on raster change', async () => {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'category-og-skip-'));
  try {
    const dataDir = path.join(repoRoot, 'data');
    const configDir = path.join(repoRoot, 'config');
    const iconsDir = path.join(repoRoot, 'assets', 'images', 'og', 'icons');
    const categoriesDir = path.join(repoRoot, 'assets', 'images', 'og', 'categories');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(configDir, { recursive: true });
    fs.mkdirSync(iconsDir, { recursive: true });
    fs.mkdirSync(categoriesDir, { recursive: true });

    fs.writeFileSync(
      path.join(dataDir, 'category_registry.json'),
      `${JSON.stringify(
        {
          categories: [
            {
              id: 'demo',
              key: 'Demo',
              slug: 'demo',
              display_name: { default: 'Demo' },
              active: true,
            },
          ],
        },
        null,
        2
      )}\n`
    );
    fs.writeFileSync(
      path.join(configDir, 'category_og_icon_map.json'),
      `${JSON.stringify(
        {
          version: 'v1',
          default_icon: 'shapes',
          slug_map: {},
          keyword_map: {},
        },
        null,
        2
      )}\n`
    );
    fs.copyFileSync(
      path.join(process.cwd(), 'assets', 'images', 'og', 'icons', 'shapes.svg'),
      path.join(iconsDir, 'shapes.svg')
    );

    const rasterPath = path.join(categoriesDir, 'demo.override.png');
    const renderRaster = (color) =>
      sharp({ create: { width: 24, height: 24, channels: 3, background: color } })
        .png()
        .toFile(rasterPath);
    await renderRaster('#123456');

    const first = await syncCategoryAssets({ repoRoot });
    expect(first.changed).toBe(true);
    expect(first.generated[0].jpg_changed).toBe(true);

    const manifest = JSON.parse(
      fs.readFileSync(path.join(categoriesDir, '.og_manifest.json'), 'utf8')
    );
    expect(manifest.encode_signature).toBe('q85:4:2:0:mozjpeg:progressive=false');
    expect(manifest.items.demo.jpg.source_signature).toContain('demo.override.png:');

    const second = await syncCategoryAssets({ repoRoot });
    expect(second.changed).toBe(false);
    expect(second.generated[0].jpg_changed).toBe(false);

    const dryRun = await syncCategoryAssets({ repoRoot, dryRun: true });
    expect(dryRun.generated[0].jpg_changed).toBe(false);

    await renderRaster('#abcdef');
    const third = await syncCategoryAssets({ repoRoot });
    expect(third.generated[0].jpg_changed).toBe(true);
  } finally {
    fs.rmSync(repoRoot, { recursive: true, force: true });
  }
});
