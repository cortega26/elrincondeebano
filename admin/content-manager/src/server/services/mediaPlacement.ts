// Plan 315 (fase 2): dónde vive una foto nueva. El servidor es la única
// autoridad — el cliente ya no decide la carpeta (antes todo caía en
// assets/images/web/ y se movía a mano).
//
// Regla: assets/images/<carpeta-de-categoría>/<archivo>. La carpeta es el slug
// de la categoría salvo cuatro categorías heredadas cuya carpeta histórica
// (snake_case) no se deriva del slug; renombrarlas rompería rutas ya
// publicadas, así que se fijan aquí.
import { basename } from 'node:path';

export const LEGACY_IMAGE_DIRS: Readonly<Record<string, string>> = Object.freeze({
  Carnesyembutidos: 'carnes_y_embutidos',
  Limpiezayaseo: 'limpieza_y_aseo',
  SnacksDulces: 'snacks_dulces',
  SnacksSalados: 'snacks_salados',
});

// El slug admite puntos (plan 100); como nombre de carpeta no puede traerlos
// ni empezar por guion: se rechaza en vez de normalizarlo en silencio.
const SAFE_DIR = /^[a-z0-9][a-z0-9_-]*$/;

export function imageDirForCategory(key: string, slug: string): string | null {
  const dir = LEGACY_IMAGE_DIRS[key] ?? slug.trim().toLowerCase();
  return SAFE_DIR.test(dir) ? dir : null;
}

export function placeInCategoryDir(targetPath: string, dir: string): string {
  const file = basename(targetPath.replace(/\\/g, '/'));
  return `assets/images/${dir}/${file}`;
}

export interface PlacementLookups {
  /** Categoría del producto (clave del registro) o undefined si no existe. */
  categoryOfProduct(productId: string): string | undefined;
  /** Slug del registro para una clave, o undefined si la clave no existe. */
  slugOfCategory(key: string): { key: string; slug: string } | undefined;
}

export type PlacementResult =
  { ok: true; targetPath: string; placed: boolean } | { ok: false; error: string };

/**
 * Reubica `targetPath` en la carpeta de su categoría.
 * - `categoryKey` explícito: debe existir en el registro (si no, error).
 * - Solo `productId`: se deriva de la categoría del producto; si no resuelve
 *   (producto sin categoría o fuera del registro) se respeta `targetPath`.
 * - Sin ninguno: se respeta `targetPath` (flujos manuales del workbench).
 */
export function resolveMediaPlacement(
  targetPath: string,
  input: { categoryKey?: string; productId?: string },
  lookups: PlacementLookups
): PlacementResult {
  const explicit = input.categoryKey?.trim();
  const key =
    explicit || (input.productId ? lookups.categoryOfProduct(input.productId) : undefined);
  if (!key) return { ok: true, targetPath, placed: false };

  const category = lookups.slugOfCategory(key);
  if (!category) {
    return explicit
      ? { ok: false, error: `Categoría desconocida: "${explicit}"` }
      : { ok: true, targetPath, placed: false };
  }
  const dir = imageDirForCategory(category.key, category.slug);
  if (!dir) {
    return {
      ok: false,
      error: `La categoría "${category.key}" no tiene una carpeta de imágenes válida`,
    };
  }
  return { ok: true, targetPath: placeInCategoryDir(targetPath, dir), placed: true };
}
