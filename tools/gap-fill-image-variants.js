// Plan 119: fill missing image variants from the canonical (shipped) image
// when the originals tree is absent. The variant pipeline reads
// assets/images/originals/ which is not committed, so products added later
// (e.g. Lomo-Ahumado-Darmax) ship the full-size image with no srcset. This
// step derives the canonical-width webp/avif variants from the product's own
// image_path (plan 235: GAP_FILL_WIDTHS mirrors the UI srcset widths —
// previously it generated 600/800/1200, which no consumer requested).
'use strict';

// Shared helpers per plan 156 — via tools/utils/image-pipeline.mjs
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const {
  REPO_ROOT,
  PRODUCT_IMAGE_WIDTHS,
  GAP_FILL_WIDTHS: WIDTHS,
  GAP_FILL_EXTENSIONS: VARIANT_EXTENSIONS,
  ensureDir,
  writeBufferIfChanged,
} = require('./utils/constants.js');
const { logger } = require('./utils/logger.mjs');

const PRODUCTS_JSON = path.join(REPO_ROOT, 'data', 'product_data.json');

function loadProducts() {
  const raw = JSON.parse(fs.readFileSync(PRODUCTS_JSON, 'utf-8'));
  return { catalog: raw, products: raw.products };
}

// Plan 235: el set canónico de anchos es el que pide la UI
// (PRODUCT_IMAGE_WIDTHS ∪ GAP_FILL_WIDTHS). Entradas image_variants con
// anchos fuera del set (p. ej. 600/800/1200) quedan muertas: sus archivos ya
// no se generan. Se descartan al cargar el catálogo y se persisten solo si
// algo cambió. Hoy data/product_data.json tiene 0 entradas (el escritor
// histórico, generate-image-variants.js, se retiró en el plan 119), así que
// es un guard defensivo contra writers futuros.
function pruneStaleImageVariantWidths(products, canonicalWidths) {
  let pruned = 0;
  for (const product of products ?? []) {
    if (!Array.isArray(product?.image_variants)) continue;
    const kept = product.image_variants.filter(
      (variant) => typeof variant?.width === 'number' && canonicalWidths.has(variant.width)
    );
    if (kept.length !== product.image_variants.length) {
      pruned += product.image_variants.length - kept.length;
      product.image_variants = kept;
    }
  }
  return pruned;
}

function selectMissingVariantPairs({
  variantsRoot,
  imagePath,
  widths = WIDTHS,
  extensions = VARIANT_EXTENSIONS,
  exists,
}) {
  if (typeof exists !== 'function') {
    throw new TypeError('selectMissingVariantPairs requires an exists predicate');
  }
  const missing = [];
  for (const width of widths) {
    for (const ext of extensions) {
      if (!exists(variantsRoot, imagePath, width, ext)) {
        missing.push({ width, ext });
      }
    }
  }
  return missing;
}

async function buildVariant(opts) {
  // Convention (plan 119): variants keep the ORIGINAL file name inside
  // w<width>/images/<category>/ — buildVariantAssetPath + publicAssetExists
  // derive the srcset from file presence, no width suffix allowed.
  const { source, variantsRoot, relDir, base, width, ext } = opts;
  const outDir = path.join(variantsRoot, `w${width}`, 'images', relDir);
  ensureDir(outDir);
  const img = sharp(source)
    .resize({ width, withoutEnlargement: true, fit: 'inside' })
    .withMetadata(false);
  const out = path.join(outDir, `${base}.${ext}`);
  // Use shared byte-compare helper for determinism (keeps output byte-identical)
  const buffer =
    ext === 'avif'
      ? await img.toFormat('avif', { cqLevel: 33 }).toBuffer()
      : await img.toFormat('webp', { quality: 75 }).toBuffer();
  writeBufferIfChanged(out, buffer);
}

async function run() {
  if (process.env.SKIP_IMAGE_OPT === '1') {
    logger.info('Skipping variant gap-fill');
    return;
  }
  const { catalog, products } = loadProducts();
  const canonicalWidths = new Set([...PRODUCT_IMAGE_WIDTHS, ...WIDTHS]);
  const prunedVariants = pruneStaleImageVariantWidths(products, canonicalWidths);
  if (prunedVariants > 0) {
    fs.writeFileSync(PRODUCTS_JSON, `${JSON.stringify(catalog, null, 2)}\n`, 'utf-8');
    logger.info(
      `[gap-fill] dropped ${prunedVariants} image_variants entr(ies) outside the canonical widths.`
    );
  }
  const variantsRoot = path.join(REPO_ROOT, 'assets', 'images', 'variants');

  // Plan 186: shared variant-existence helper (was a local duplicate of
  // image-pipeline.mjs) and a bounded pool for encodes (was one await at a
  // time). Dynamic imports: this script is CJS, the helpers are ESM.
  const { runTasksBounded } = await import('./run-parallel.mjs');
  const { variantExists: sharedVariantExists } = await import('./utils/image-pipeline.mjs');
  const os = require('node:os');

  const tasks = [];
  const builtByProduct = new Map();
  for (const product of products) {
    const imagePath = product.image_path || '';
    if (!imagePath.startsWith('assets/images/')) continue;
    const source = path.join(REPO_ROOT, imagePath);
    if (!fs.existsSync(source)) continue;

    const relDir = path.dirname(imagePath.replace(/^assets\/images\//, ''));
    const base = path.basename(imagePath, path.extname(imagePath));
    const missingPairs = selectMissingVariantPairs({
      variantsRoot,
      imagePath,
      exists: sharedVariantExists,
    });
    if (missingPairs.length === 0) continue;

    const built = [];
    builtByProduct.set(imagePath, built);
    for (const { width: w, ext } of missingPairs) {
      const opts = { source, variantsRoot, relDir, base, width: w, ext };
      tasks.push(async () => {
        await buildVariant(opts);
        built.push(`${w}.${ext}`);
      });
    }
  }

  await runTasksBounded(tasks, os.cpus().length);

  let filled = 0;
  let updated = 0;
  for (const [imagePath, built] of builtByProduct) {
    if (built.length > 0) {
      built.sort();
      filled += built.length;
      updated += 1;
      logger.info(`[gap-fill] ${imagePath}: +${built.join(', ')}`);
    }
  }

  logger.info(`Variant gap-fill: ${filled} variants generated for ${updated} products.`);
}

module.exports = { pruneStaleImageVariantWidths, selectMissingVariantPairs };

if (require.main === module) {
  run().catch((err) => {
    logger.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
