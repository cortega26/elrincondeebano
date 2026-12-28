import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  catalogChanges,
  createDefaultManifest,
  isOwnedPath,
} from '../../src/domain/publication/publicationService.ts';
import { productReadSchema, productSchema } from '../../src/shared/schemas/product.ts';

// Plan 296 Fase 2: guardrail de privacidad — costos, márgenes y competencia
// viven solo en data/.pricing/ (gitignored), nunca en product_data.json,
// backups versionados, schema de producto ni el manifiesto de publicación.

const PRIVATE_FIELDS = [
  'cost_source',
  'manual_cost',
  'landed_cost',
  'tax_included',
  'pack_quantity',
  'competitor_source',
  'competitor_name',
  'competitor_ean',
  'competitor_sku',
  'competitor_url',
  'competitor_regular_price',
  'competitor_promo_price',
  'promo_type',
  'promo_limit_qty',
  'promo_ends_at',
  'min_markup_percent',
  'fixed_fee_clp',
  'margin',
  'floor',
] as const;

const REPO_ROOT = resolve(process.cwd(), '..', '..');

function trackedPaths(paths: string[]): string[] {
  const result = execFileSync('git', ['ls-files', '--', ...paths], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  return result
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function findForbiddenKeys(value: unknown, path = '$'): string[] {
  const found: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => found.push(...findForbiddenKeys(item, `${path}[${index}]`)));
    return found;
  }
  if (!value || typeof value !== 'object') return found;
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if ((PRIVATE_FIELDS as readonly string[]).includes(key)) {
      found.push(`${path}.${key}`);
    }
    found.push(...findForbiddenKeys(nested, `${path}.${key}`));
  }
  return found;
}

describe('privacidad del dominio de precios (plan 296 Fase 2)', () => {
  it('git ignora data/.pricing y backups locales (índice y copias)', () => {
    const paths = [
      'data/.pricing/pricing.json',
      'data/.pricing/pricing.json.backup_20261227',
      'data/backups/20261227/catalog.json',
      'data/backups-index.json',
    ];
    for (const path of paths) {
      const out = execFileSync('git', ['check-ignore', path], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      })
        .toString()
        .trim();
      expect(out, path).toBe(path);
    }
    expect(trackedPaths(['data/.pricing', 'data/backups', 'data/backups-index.json'])).toEqual([]);
  });

  it('el manifiesto de publicación no posee rutas de pricing ni backups', () => {
    const manifest = createDefaultManifest();
    for (const path of [
      'data/.pricing/pricing.json',
      'data/.pricing/pricing.json.backup_20261227',
      'data/backups/20261227/catalog.json',
      'data/backups-index.json',
    ]) {
      expect(isOwnedPath(path, manifest.ownedPaths), path).toBe(false);
    }
    expect(
      catalogChanges(manifest, {
        hasConflicts: false,
        dirty: true,
        staged: ['data/.pricing/pricing.json'],
        unstaged: ['data/backups-index.json'],
        untracked: ['data/backups/20261227/catalog.json'],
        branch: 'main',
      })
    ).toEqual([]);
  });

  it('el schema de producto no expone campos de costo, competencia ni margen', () => {
    for (const schema of [productReadSchema, productSchema]) {
      const shapeKeys = Object.keys(schema.shape);
      for (const field of PRIVATE_FIELDS) {
        expect(shapeKeys, field).not.toContain(field);
      }
    }
    const parsed = productReadSchema.parse({
      name: 'Producto',
      price: 1000,
      manual_cost: 500,
      competitor_regular_price: 900,
    }) as Record<string, unknown>;
    expect(parsed).not.toHaveProperty('manual_cost');
    expect(parsed).not.toHaveProperty('competitor_regular_price');
  });

  it('escanea el JSON crudo del catálogo y backups locales sin campos privados', () => {
    const dataDir = resolve(REPO_ROOT, 'data');
    const productFile = resolve(dataDir, 'product_data.json');
    const raw = readFileSync(productFile, 'utf8');
    expect(findForbiddenKeys(JSON.parse(raw))).toEqual([]);
    for (const field of PRIVATE_FIELDS) {
      expect(raw, `data/product_data.json debe omitir "${field}"`).not.toContain(`"${field}"`);
    }

    const backupFiles = existsSync(dataDir)
      ? readdirSync(dataDir, { withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name.includes('.backup_'))
          .map((entry) => resolve(dataDir, entry.name))
      : [];
    const collectJson = (folder: string): string[] => {
      if (!existsSync(folder)) return [];
      return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const full = resolve(folder, entry.name);
        if (entry.isDirectory()) return collectJson(full);
        return entry.isFile() && entry.name.endsWith('.json') ? [full] : [];
      });
    };
    for (const file of [...backupFiles, ...collectJson(resolve(dataDir, 'backups'))]) {
      const content = readFileSync(file, 'utf8');
      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        continue;
      }
      expect(findForbiddenKeys(parsed), file).toEqual([]);
    }

    // Plan 319: copias generadas del storefront (si el build las creó) tampoco
    // pueden contener campos privados de costo/competencia/margen.
    const generatedCopies = [
      resolve(REPO_ROOT, 'astro-poc', 'src', 'data', 'products.json'),
      resolve(REPO_ROOT, 'public', 'data', 'product_data.json'),
      resolve(REPO_ROOT, 'astro-poc', 'dist', 'data', 'product_data.json'),
    ];
    for (const file of generatedCopies) {
      if (!existsSync(file)) continue;
      const content = readFileSync(file, 'utf8');
      expect(findForbiddenKeys(JSON.parse(content)), file).toEqual([]);
      for (const field of PRIVATE_FIELDS) {
        expect(content, `${file} debe omitir "${field}"`).not.toContain(`"${field}"`);
      }
    }
  });
});
