# Plan 315: Subida de JPG en el Content Manager → WebP + AVIF optimizados de verdad

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente. Si ocurre algo de la sección "STOP conditions", detente y
> reporta — no improvises. Al terminar, actualiza la fila en
> `plans/README.md` y, al marcar DONE, `git mv` este archivo a
> `plans/archive/` en el mismo commit.

> **Drift check (run first)**: `git diff --stat HEAD -- admin/content-manager/src/server/services/mediaJobs.ts admin/content-manager/src/server/routes/mediaApplyRoutes.ts admin/content-manager/src/web/app/components/ProductImageUploader.tsx tools/utils/constants.js`

## Status

- **State**: DONE — 2026-12-19 (`b42f1f2d`; cierre de CI en `643be569` y el commit de variantes de publicación)
- **Priority**: P2
- **Effort**: S
- **Risk**: LOW — cambia solo los jobs de media del admin y una línea del
  cliente; no toca catálogo existente ni el storefront.
- **Depends on**: none. Coordina con el plan 308 (decide q50 vs q60 de AVIF):
  este plan fija la constante en un solo lugar para que 308 la cambie ahí.
- **Category**: admin/media
- **Planned at**: commit `b9937e41`, 2026-12-19

## Why this matters

El operador sube fotos JPG desde el celular y hoy las convierte a mano: el
catálogo ya es 189 WebP de 203 productos. El Content Manager _parece_ hacer
la conversión, pero no la hace del todo:

- `runVariantJob` (`mediaJobs.ts:77-79`) llama `sharp(...).resize(...).toBuffer()`
  sin `.webp()`. Sharp conserva el formato de entrada, así que la «variante
  web» de un JPG sigue siendo JPEG: `canonicalTargetFor`
  (`mediaApplyRoutes.ts:205-214`) la promueve como `foo-480.jpg`, y el archivo
  intermedio se llama `…-variant-480.webp` aunque no lo sea.
- `runAvifJob` (`mediaJobs.ts:55`) codifica el AVIF a resolución completa, con
  `quality: 60` fijo y sin `.rotate()`: una foto de celular de 4000 px puede
  superar el guardrail de 800 KB (`image-size-check.mjs`), y la orientación
  EXIF se pierde.
- Ninguno de los dos jobs tiene tests.

## Current state

- Subida: `ProductImageUploader.tsx:111-165` — acepta PNG/JPG/WebP/AVIF, sube
  base64 a `POST /media/upload` (tope 10 MB, magic bytes, a staging), luego
  crea intents `variant` y `avif` y los aplica. `image_path` queda como
  `-480.<ext original>` y `image_avif_path` como `<base>.avif`.
- `GAP_FILL_EXTENSIONS = ['webp','avif']` y `PRODUCT_IMAGE_WIDTHS =
[200,320,400,480,640]` (`tools/utils/constants.js:13,18`): el build ya
  genera variantes por ancho en WebP+AVIF a partir de `image_path`.
- Tests existentes de media: `admin/content-manager/test/integration/`
  `mediaUpload.test.ts`, `mediaApplyOutputs.test.ts`, `mediaWorkbench.test.ts`.
  Ninguno ejecuta `runVariantJob`/`runAvifJob` con una imagen real.

## Scope

**In scope**:

- `admin/content-manager/src/server/services/mediaJobs.ts`
- `admin/content-manager/src/server/routes/mediaApplyRoutes.ts` (`canonicalTargetFor`)
- `admin/content-manager/src/web/app/components/ProductImageUploader.tsx` (cálculo de `variantPath`)
- Tests nuevos en `admin/content-manager/test/` (suite viva; sin carpetas nuevas)
- `docs/operations/CATALOG_CHANGES.md` (una nota sobre el flujo JPG → WebP/AVIF)

**Out of scope**:

- Cambiar calidad del sync de build (`tools/sync-avif-assets.js`, q50) o decidir
  q50 vs q60 — es del plan 308; aquí solo se centraliza la constante.
- Tocar el esquema del intent (`type` sigue siendo `avif|variant|og|og-delete`).
- Cambiar qué ruta guarda `image_path` (hoy la variante 480). Si en el Step 0
  resulta que eso limita los anchos 640 del build, repórtalo; no lo cambies.
- Migrar productos existentes ni los 5 JPG/2 PNG ya en catálogo.

## Steps

### Step 0: Baseline y verificación de supuestos

1. `npm run admin:test` verde (baseline).
2. Lee `mediaApplyRoutes.ts` completo y confirma qué se promueve a canónico:
   solo los outputs de los intents, no el JPG original de staging. Si el JPG
   original llegara a `assets/images/`, STOP (cambia el alcance: habría que
   normalizarlo también).
3. Con una foto JPG de prueba grande (usa `sharp` para generar una sintética de
   4000×3000 con EXIF `Orientation=6` en un tmpdir), ejecuta hoy
   `runVariantJob` y `runAvifJob` y registra: formato real del variant
   (`sharp(buf).metadata().format`), dimensiones y bytes del AVIF. Esto
   confirma el hallazgo y queda como «antes» en el PR.

**Verify**: formato del variant = `jpeg` (confirma el bug) y bytes del AVIF anotados.

### Step 1: Constantes y normalización compartida

En `mediaJobs.ts`, define una vez:

```ts
export const MEDIA_MAX_SIDE = 1280; // ≥ 2× el ancho mayor del build (640)
export const MEDIA_WEBP_QUALITY = 80;
export const MEDIA_AVIF_QUALITY = 60; // plan 308 puede cambiarla aquí
export const MEDIA_AVIF_EFFORT = 4;
```

y un helper `normalize(src)` = `sharp(src).rotate().resize({ width: MEDIA_MAX_SIDE, height: MEDIA_MAX_SIDE, fit: 'inside', withoutEnlargement: true })`.
`.rotate()` sin argumentos aplica y descarta la orientación EXIF. No
conserves metadatos (sharp los descarta por defecto: no llames
`withMetadata`).

**Verify**: typecheck del admin verde.

### Step 2: `runVariantJob` produce WebP real

- `normalize(...).resize({ width: 480, withoutEnlargement: true }).webp({ quality: MEDIA_WEBP_QUALITY }).toBuffer()`.
- Nombre intermedio: `variant-480.webp` (ya lo es; ahora es verdad).
- `canonicalTargetFor` para `variant`:
  `base.replace(/\.[a-z0-9]+$/i, '-480.webp')` (de `foo.jpg` → `foo-480.webp`).
- `ProductImageUploader.tsx:148`: `variantPath = targetPath.replace(/\.[a-z0-9]+$/i, '-480.webp')`.
  El caso `ext === 'avif'` (subida directa de AVIF) no cambia.

**Verify**: el test del Step 4 confirma `format === 'webp'` y ancho ≤ 480.

### Step 3: `runAvifJob` normalizado

- `normalize(...).avif({ quality: MEDIA_AVIF_QUALITY, effort: MEDIA_AVIF_EFFORT }).toBuffer()`.
- Elimina el `void expected;` y la variable muerta `expected` (código muerto
  hoy; el destino lo calcula `canonicalTargetFor`).

**Verify**: el test del Step 4 confirma lado mayor ≤ `MEDIA_MAX_SIDE`.

### Step 4: Tests (suite viva, `admin/content-manager/test/`)

Archivo nuevo `integration/mediaJobsEncode.test.ts` (o dentro de
`mediaApplyOutputs.test.ts` si encaja), con imágenes sintéticas generadas con
`sharp` en un tmpdir (nada binario versionado):

1. JPG 4000×3000 → `runVariantJob`: `format === 'webp'`, `width <= 480`.
2. JPG 4000×3000 → `runAvifJob`: `format === 'heif'` (sharp reporta AVIF así) y
   `max(width,height) <= 1280`, con bytes < los del JPG fuente.
3. JPG con `Orientation=6` (6000×4000 declarado rotado): la salida queda en
   retrato (alto > ancho) — prueba de `.rotate()`.
4. `withoutEnlargement`: PNG 200×200 no se agranda en ninguno de los dos jobs.
5. `canonicalTargetFor` (vía el test de apply existente): `foo.jpg` →
   `foo-480.webp` y `foo.avif`; `foo.png` y `foo.jpeg` igual.
6. Cancelación: `isCancelled()=true` devuelve `{ok:false, error:'Cancelled'}`
   (regresión del comportamiento actual, hoy sin cobertura).

**Verify**: `npm run admin:test` verde con los casos nuevos.

### Step 5: Docs y gates

- Nota breve en `docs/operations/CATALOG_CHANGES.md`: subir JPG/PNG desde el
  admin ya genera WebP (480) + AVIF normalizados; no hace falta convertir a
  mano.
- Gates: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run guardrails:assets`.

## Fase 2 — la carpeta la decide el servidor (2026-12-19)

**Problema raíz**: el uploader fijaba `assets/images/web/` en el cliente, así
que toda foto nueva caía ahí y había que moverla a mano a la carpeta de su
categoría (9 productos terminaron en `web/`).

**Diseño**:

- `admin/content-manager/src/server/services/mediaPlacement.ts`: carpeta =
  slug de la categoría, salvo cuatro carpetas históricas no derivables
  (`LEGACY_IMAGE_DIRS`). Slugs inseguros (puntos, `..`, guion inicial) se
  rechazan, no se normalizan.
- `POST /media/intents` (solo `avif`/`variant`) acepta `category_key`
  (nuevo en OpenAPI + `codegen:openapi`) o deriva la categoría de
  `product_id`; reubica `target_path` a `assets/images/<carpeta>/<archivo>`.
  Clave explícita desconocida ⇒ 422; derivada que no resuelve ⇒ se respeta
  la ruta del operador; sin ninguna ⇒ ruta intacta (workbench manual).
- `ProductImageUploader` exige categoría, envía `category_key` y toma las
  rutas finales de `intent.target_path` (lo que devolvió el servidor).
- Tests: `mediaPlacement.test.ts` (unidad + `POST /media/intents`) y dos casos
  nuevos en `uxOverhaul.test.tsx` (JPG → carpeta de categoría; sin categoría
  no se envía nada).

**Deferred:** mover los otros 8 productos que siguen en `assets/images/web/`
(`Almendras` es de la misma categoría que Pistacho). La reubicación al cambiar
la categoría de un producto ya existe (plan 097, `mediaRelocation.ts`) pero usa
la clave cruda como carpeta y no coincide con la convención real: ver plan 316.

## Test plan

- Nuevos: los 6 casos del Step 4 (jobs reales con sharp, sin mocks).
- Existentes como red: `mediaUpload`, `mediaApplyOutputs`, `mediaWorkbench`,
  `uxOverhaul.test.tsx` (uploader).
- Manual (una vez): `npm run admin:dev`, subir un JPG de celular a un
  producto de prueba; comprobar en Medios que `image_path` termina en
  `-480.webp`, que `image_avif_path` existe y que ambos pesan < 200 KB.
  Descartar el cambio de catálogo de prueba (`git restore`).

## Done criteria

- [x] Variante de JPG/PNG sale en WebP real (`format === 'webp'`), no JPEG
- [x] AVIF con lado mayor ≤ 1280 px y orientación EXIF aplicada
- [x] Calidades/esfuerzo/tamaño máximo en constantes únicas exportadas
- [x] `canonicalTargetFor` y `ProductImageUploader` coinciden (`-480.webp`)
- [x] 6 tests nuevos verdes; `lint` + `typecheck` + `test` + `guardrails:assets` verdes
- [x] Fila 315 en `plans/README.md`

## STOP conditions

- El Step 0 muestra que el JPG original se promueve a `assets/images/`: el
  alcance cambia; reporta antes de seguir.
- Algún producto existente depende de que `-480.<ext>` conserve la extensión
  original (grep `-480\.` en `data/` y `astro-poc/src`): reporta la lista.
- `guardrails:assets` falla por assets previos ajenos a este cambio: no los
  «arregles» aquí; repórtalos.

## Maintenance notes

- La calidad AVIF (q60 aquí, q50 en `tools/sync-avif-assets.js`) sigue
  divergente hasta que el plan 308 decida; el cambio es una constante.
- **Deferred:** job `webp` independiente y `<picture>` AVIF→WebP→JPG en el
  storefront — el build ya emite WebP+AVIF por ancho; reabrir solo si se
  mide que falta cobertura de formato en navegadores objetivo.
- **Deferred:** vista previa de pesos (antes/después) en la UI de subida.
- La publicación del admin (`ValidationAdapter.runAllValidations`) ejecuta
  `images:gap-fill` tras `images:avif`, igual que el preflight. Sin ese paso,
  cada foto nueva dejaba `assets/images/variants/w*` sin commitear y el job
  «Verify catalog build artifacts» fallaba por deriva (visto con
  `doritos-480.webp` en `22ba1ff1`).
