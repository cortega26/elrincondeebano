import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import sharp, { type Sharp } from 'sharp';

// Allowlisted media jobs (plan 063 step 3): fixed arguments only, never
// browser-controlled flags. Diagnostics are captured and sanitized; the
// canonical assets are never touched until apply.

// Plan 315: una sola fuente de verdad para el encode de uploads. El lado
// máximo es ≥ 2× el ancho mayor del build (PRODUCT_IMAGE_WIDTHS = 640).
// La calidad AVIF diverge a propósito de tools/sync-avif-assets.js (q50) hasta
// que el plan 308 decida; cambiarla es editar esta constante.
export const MEDIA_MAX_SIDE = 1280;
export const MEDIA_WEBP_QUALITY = 80;
export const MEDIA_AVIF_QUALITY = 60;
export const MEDIA_AVIF_EFFORT = 4;
export const MEDIA_VARIANT_WIDTH = 480;

export type MediaJobInput = {
  repoRoot: string;
  stagingRoot: string;
  sourcePath: string; // absolute path of the staged file
  targetRelativePath: string; // canonical relative path under assets/images/
  categorySlug?: string;
  onProgress: (percent: number) => void;
  isCancelled: () => boolean;
};

export interface MediaJobResult {
  ok: boolean;
  outputs: string[]; // staged output paths (absolute)
  // Plan 089: 'canonical' jobs (category OG) write the canonical asset at
  // run time — apply verifies the canonical state instead of promoting
  // staged files. Default is 'staged'.
  output_kind?: 'staged' | 'canonical';
  error?: string;
}

// Plan 315: `.rotate()` sin argumentos aplica la orientación EXIF y la
// descarta; sharp no conserva metadatos por defecto. `fit: 'inside'` limita el
// lado mayor sin deformar y `withoutEnlargement` nunca agranda una foto chica.
function normalize(sourcePath: string): Sharp {
  return sharp(sourcePath).rotate().resize({
    width: MEDIA_MAX_SIDE,
    height: MEDIA_MAX_SIDE,
    fit: 'inside',
    withoutEnlargement: true,
  });
}

async function hashFile(path: string): Promise<string> {
  const data = await readFileSync(path);
  return createHash('sha256').update(data).digest('hex');
}

async function writeOutput(
  input: MediaJobInput,
  fileName: string,
  buffer: Buffer
): Promise<string> {
  const outPath = resolve(input.stagingRoot, `${input.sourcePath.split('/').pop()}-${fileName}`);
  const { writeFileSync } = await import('node:fs');
  writeFileSync(outPath, buffer, { flush: true });
  return outPath;
}

export async function runAvifJob(input: MediaJobInput): Promise<MediaJobResult> {
  if (!existsSync(input.sourcePath)) {
    return { ok: false, outputs: [], error: `Staged file not found: ${input.sourcePath}` };
  }
  input.onProgress(10);
  if (input.isCancelled()) return { ok: false, outputs: [], error: 'Cancelled' };

  try {
    const buffer = await normalize(input.sourcePath)
      .avif({ quality: MEDIA_AVIF_QUALITY, effort: MEDIA_AVIF_EFFORT })
      .toBuffer();
    if (input.isCancelled()) return { ok: false, outputs: [], error: 'Cancelled' };
    input.onProgress(80);

    const output = await writeOutput(input, 'avif.avif', buffer);
    input.onProgress(95);
    return { ok: true, outputs: [output] };
  } catch (err) {
    return { ok: false, outputs: [], error: `AVIF conversion failed: ${(err as Error).message}` };
  }
}

export async function runVariantJob(input: MediaJobInput): Promise<MediaJobResult> {
  if (!existsSync(input.sourcePath)) {
    return { ok: false, outputs: [], error: `Staged file not found: ${input.sourcePath}` };
  }
  input.onProgress(10);
  if (input.isCancelled()) return { ok: false, outputs: [], error: 'Cancelled' };

  try {
    const buffer = await normalize(input.sourcePath)
      .resize({ width: MEDIA_VARIANT_WIDTH, withoutEnlargement: true })
      .webp({ quality: MEDIA_WEBP_QUALITY })
      .toBuffer();
    if (input.isCancelled()) return { ok: false, outputs: [], error: 'Cancelled' };
    input.onProgress(80);

    const output = await writeOutput(input, 'variant-480.webp', buffer);
    input.onProgress(95);
    return { ok: true, outputs: [output] };
  } catch (err) {
    return {
      ok: false,
      outputs: [],
      error: `Variant generation failed: ${(err as Error).message}`,
    };
  }
}

function runOgTool(
  repoRoot: string,
  slug: string,
  operation: 'generate' | 'delete'
): Promise<{ code: number; stderr: string }> {
  return new Promise((resolvePromise) => {
    // Plan 290: the retired Python module is gone; the canonical Node tool
    // owns generate/delete now.
    const args = [
      'tools/generate-category-og.mjs',
      operation === 'generate' ? '--one' : '--delete',
      slug,
      '--repo-root',
      repoRoot,
    ];
    const child = spawn(process.execPath, args, {
      cwd: repoRoot,
      shell: false,
      timeout: 60_000,
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      resolvePromise({ code: code ?? -1, stderr: stderr.slice(0, 2000) });
    });
    child.on('error', (err) => {
      resolvePromise({ code: -1, stderr: err.message });
    });
  });
}

export async function runCategoryOgJob(
  input: MediaJobInput,
  operation: 'generate' | 'delete'
): Promise<MediaJobResult> {
  const slug = input.categorySlug;
  if (!slug) {
    return { ok: false, outputs: [], error: 'Missing category slug for OG job' };
  }
  input.onProgress(20);
  const { code, stderr } = await runOgTool(input.repoRoot, slug, operation);
  if (input.isCancelled()) return { ok: false, outputs: [], error: 'Cancelled' };
  input.onProgress(90);
  if (code !== 0) {
    return {
      ok: false,
      outputs: [],
      error: `Category OG ${operation} failed (exit ${code}): ${sanitizeDiagnostics(stderr)}`,
    };
  }
  return {
    ok: true,
    output_kind: 'canonical',
    outputs: [resolve(input.repoRoot, 'assets', 'images', 'og', 'categories', `${slug}.png`)],
  };
}

function sanitizeDiagnostics(text: string): string {
  return text
    .replace(/\/[^\s]*\/home[^\s]*/g, '[REDACTED]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[REDACTED]')
    .trim()
    .slice(0, 500);
}

export { hashFile };
