// Plan 315: los jobs de media codifican de verdad — variante WebP real, AVIF
// con lado mayor acotado, EXIF aplicado y sin agrandar fotos chicas. Imágenes
// sintéticas generadas con sharp en un tmpdir (nada binario versionado).
import { test, expect, beforeAll, afterAll } from 'vitest';
import sharp, { type Metadata } from 'sharp';
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  runAvifJob,
  runVariantJob,
  MEDIA_MAX_SIDE,
  type MediaJobInput,
} from '../../src/server/services/mediaJobs.ts';

let dir = '';
let bigJpg = '';
let rotatedJpg = '';
let smallPng = '';

// Gradiente + ruido determinista: comprimible como una foto, no un bloque plano.
function photoPixels(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      const n = (x * 31 + y * 17) & 15;
      buf[i] = (x * 255) / width + n;
      buf[i + 1] = (y * 255) / height + n;
      buf[i + 2] = ((x + y) * 255) / (width + height) + n;
    }
  }
  return buf;
}

function input(sourcePath: string, overrides: Partial<MediaJobInput> = {}): MediaJobInput {
  return {
    repoRoot: dir,
    stagingRoot: dir,
    sourcePath,
    targetRelativePath: 'assets/images/web/foto.jpg',
    onProgress: () => undefined,
    isCancelled: () => false,
    ...overrides,
  };
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cm-media-jobs-'));
  bigJpg = join(dir, 'big.jpg');
  rotatedJpg = join(dir, 'rotated.jpg');
  smallPng = join(dir, 'small.png');
  const raw = (w: number, h: number) => ({ raw: { width: w, height: h, channels: 3 as const } });
  await sharp(photoPixels(4000, 3000), raw(4000, 3000)).jpeg({ quality: 90 }).toFile(bigJpg);
  // 4000×3000 almacenado + Orientation=6 → se muestra en retrato (3000×4000).
  await sharp(photoPixels(4000, 3000), raw(4000, 3000))
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .toFile(rotatedJpg);
  await sharp(photoPixels(200, 200), raw(200, 200)).png().toFile(smallPng);
}, 60_000);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function metaOf(path: string): Promise<Metadata> {
  return sharp(readFileSync(path)).metadata();
}

test('runVariantJob de un JPG produce WebP real de ≤ 480 px', async () => {
  const res = await runVariantJob(input(bigJpg));
  expect(res.ok).toBe(true);
  const meta = await metaOf(res.outputs[0]!);
  expect(meta.format).toBe('webp');
  expect(meta.width).toBeLessThanOrEqual(480);
});

test('runAvifJob de un JPG produce AVIF acotado y más liviano que el origen', async () => {
  const res = await runAvifJob(input(bigJpg));
  expect(res.ok).toBe(true);
  const out = res.outputs[0]!;
  const meta = await metaOf(out);
  expect(meta.format).toBe('heif'); // sharp reporta AVIF como heif
  expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(MEDIA_MAX_SIDE);
  expect(statSync(out).size).toBeLessThan(statSync(bigJpg).size);
}, 60_000);

test('la orientación EXIF se aplica (retrato tras rotar)', async () => {
  const res = await runAvifJob(input(rotatedJpg));
  expect(res.ok).toBe(true);
  const meta = await metaOf(res.outputs[0]!);
  expect(meta.height ?? 0).toBeGreaterThan(meta.width ?? 0);

  const variant = await runVariantJob(input(rotatedJpg));
  const vmeta = await metaOf(variant.outputs[0]!);
  expect(vmeta.height ?? 0).toBeGreaterThan(vmeta.width ?? 0);
}, 60_000);

test('una imagen chica no se agranda (withoutEnlargement)', async () => {
  const variant = await runVariantJob(input(smallPng));
  const vmeta = await metaOf(variant.outputs[0]!);
  expect(vmeta.width).toBe(200);

  const avif = await runAvifJob(input(smallPng));
  const ameta = await metaOf(avif.outputs[0]!);
  expect(ameta.width).toBe(200);
  expect(ameta.height).toBe(200);
});

test('isCancelled() corta ambos jobs antes de codificar', async () => {
  const cancelled = input(bigJpg, { isCancelled: () => true });
  expect(await runVariantJob(cancelled)).toMatchObject({ ok: false, error: 'Cancelled' });
  expect(await runAvifJob(cancelled)).toMatchObject({ ok: false, error: 'Cancelled' });
});
