# Plan 300: Pipeline de imágenes honesto — AVIF donde falta, OG a peso web y un gate de hash que sí salta en CI

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- tools/gap-fill-image-variants.js tools/preflight-hash.mjs tools/utils/category-og.mjs tools/generate-home-og.mjs tools/utils/constants.js package.json .github/workflows/ci.yml .github/workflows/static.yml astro-poc/src/lib/product-card-helpers.ts`

## Status

- **Priority**: P2
- **Effort**: S–M
- **Risk**: LOW (generación de assets; los gates de hash ya cubren los generadores)
- **Depends on**: none
- **Category**: perf
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

Tres desperdicios medidos en el pipeline de imágenes: (1) el gap-fill
considera un ancho "relleno" si existe CUALQUIER extensión, así que un
ancho solo-WebP nunca genera su AVIF — medido sobre el catálogo de 199:
73 de 109 productos en stock con imagen local son solo-WebP en todos los
anchos, y el home construido rinde 22/53 cards con fuente AVIF; (2) las
imágenes OG se codifican a q88–95 4:4:4 (~600 KB el home) cuando el
consumidor es un scraper de WhatsApp/social a tamaños de preview —
q85/4:2:0 mide ~55% menos sin diferencia perceptible; (3) el gate de
hash del preflight nunca salta en CI para el paso más caro (OG de
categorías) porque los inputs de directorio hashean por `mtimeMs:size`
y un checkout fresco trae mtimes nuevos, y el workflow de deploy ni
siquiera restaura la caché: encodes mozjpeg repetidos 2–3 veces por push.

## Current state

- `tools/gap-fill-image-variants.js:105-113`:
  ```js
  const missing = WIDTHS.filter(
    (w) => !VARIANT_EXTENSIONS.some((ext) => sharedVariantExists(variantsRoot, imagePath, w, ext))
  );
  // ...
  for (const w of missing) for (const ext of VARIANT_EXTENSIONS) { if (exists) continue; ... }
  ```
  El loop interno por-extensión (que sí agregaría el AVIF faltante) es inalcanzable para anchos con WebP presente.
- Consumo: `astro-poc/src/lib/product-card-helpers.ts:43` deriva la fuente AVIF de la presencia del archivo; `astro-poc/src/components/ProductCard.astro:50` rinde `<source type="image/avif">` solo si existe srcset AVIF. Muestra medida en la auditoría: encode WebP→AVIF de un producto solo-WebP, w200 6.964→4.550 B, w400 19.352→10.683 B.
- OG: `tools/generate-home-og.mjs:35` q95 `chromaSubsampling:'4:4:4'`; `tools/utils/constants.js:25` `OG_JPG_QUALITY=88`, `HOME_OG_QUALITY=95`; `tools/utils/category-og.mjs:599,612` misma receta q88/4:4:4. Medido: `home.og.jpg` 599.504 B, `printing.og.jpg` 524.847 B, mayor categoría 373 KB; 22 JPGs ≈ 4,0 MB del dist de 43 MB.
- Preflight: `tools/preflight-hash.mjs:85` hashea dirs como `mtimeMs:size` por archivo y `:116` los declara así; `package.json:56` (`images:og:categories`) declara directorios como inputs. CI restaura caché en `ci.yml:130` pero los mtimes no matchean nunca; `.github/workflows/static.yml:86` construye sin restaurar caché alguna. `category-og.mjs:649` re-encoda rasters (14 de 21 categorías) incondicionalmente cuando el paso corre, y `:722` `syncCategoryAssets` espera cada categoría en serie. La ruta SVG ya saltea por hash-vs-salida (`:651`), patrón a espejar.

## Commands you will need

| Purpose           | Command                                                                                | Provenance | Expected on success        |
| ----------------- | -------------------------------------------------------------------------------------- | ---------- | -------------------------- |
| Install           | `HUSKY=0 npm ci`                                                                       | declared   | exit 0                     |
| Gap-fill          | `npm run images:gap-fill`                                                              | declared   | exit 0, log de construidos |
| OG (todos)        | `npm run images:og:home && npm run images:og:printing && npm run images:og:categories` | declared   | exit 0                     |
| Lint imágenes     | `npm run lint:images`                                                                  | declared   | exit 0                     |
| Guardrails assets | `npm run guardrails:assets`                                                            | declared   | exit 0                     |
| Build rápido      | `npm run build:fast`                                                                   | declared   | exit 0                     |

## Scope

**In scope**:

- `tools/gap-fill-image-variants.js` (+ su test, crear o extender el existente que localices con grep)
- `tools/utils/constants.js`, `tools/generate-home-og.mjs`, `tools/utils/category-og.mjs` (solo constantes de encode + skip de raster + paralelismo del loop)
- `tools/preflight-hash.mjs` (hash de contenido para directorios)
- `.github/workflows/static.yml` (restaurar la misma caché de preflight que `ci.yml:130`)
- Assets generados resultantes (variantes AVIF nuevas, OG re-encodadas) — entran en el commit como cualquier asset del pipeline

**Out of scope**:

- La decisión q50 (`tools/sync-avif-assets.js:64`) vs q60 (admin `mediaJobs.ts:55`) del pipeline de VARIANTS de producto: es el plan 312 (ingest del MCP) y no se toca aquí. Este plan solo baja la calidad de las OG de marca/categoría.
- Cambiar anchos de variantes, formatos servidos, o el marcado de `ProductCard` (el consumo ya deriva de presencia de archivo).
- El CSS/fluido del refinamiento (plan 302).

## Git workflow

- Branch: `advisor/300-image-pipeline-perf`.
- Commits por bloque: `fix(images): gap-fill generates missing AVIF pairs (plan 300)`, `perf(images): web-typical OG encode quality (plan 300)`, `perf(build): content-hash directory inputs and restore preflight cache in deploy (plan 300)`.

## Steps

### Step 0: Baseline y conteo inicial

`HUSKY=0 npm ci`; corre `npm run images:gap-fill` sobre el árbol sin tocar y anota cuántos construye (debería ser ~0 para productos WebP-only: ése es el bug). Conteo de referencia de la auditoría: 73/109 productos en stock solo-WebP (verifícalo con tu propio conteo sobre `data/product_data.json` + variantes y anota el número real en el PR).

### Step 1: Gap-fill por pares (ancho, extensión)

Reemplaza el filtro por-ancho (`:105`) por la enumeración directa de pares faltantes: para cada `(w, ext)` de `WIDTHS × VARIANT_EXTENSIONS`, tarea si `!sharedVariantExists(...)`. El loop interno actual ya hace el chequeo por par: colapsa ambos niveles en la enumeración de pares y conserva `runTasksBounded` tal cual.

Corre la generación real: se esperan ~365 archivos nuevos (73 productos × 5 anchos; el número exacto sale de tu conteo del Step 0). Segunda corrida inmediata ⇒ 0 construidos (idempotencia).

Test de la lógica de selección: localiza el suite existente de gap-fill o crea `test/gap-fill-variants.test.js` con directorios fixture temporales (webp sí, avif no en un ancho; ninguno en otro) asertando los pares exactos pedidos. Si la selección vive inline en un script no importable, extrae una función pura exportable SIN cambiar la CLI del script (guarda `main()` tras el patrón de doble-entrada de la casa: compara `process.argv[1]` con `import.meta.url`, como en otros tools).

**Verify**: segunda corrida `images:gap-fill` construye 0; test nuevo verde; `lint:images` + `guardrails:assets` exit 0.

### Step 2: OG a calidad de preview web

- `constants.js:25`: baja `OG_JPG_QUALITY`/`HOME_OG_QUALITY` a 82–85 y cambia la subsampling a `'4:2:0'` donde se aplican (`generate-home-og.mjs:35`, `category-og.mjs:599,612` — centraliza en las constantes si cada call site define lo suyo, tocando lo mínimo).
- Regenera con los scripts OG de la tabla. Inspección visual obligatoria: home, printing y una categoría — compara lado a lado contra los JPG actuales (están en git; `git show HEAD:assets/images/og/home.og.jpg` a un archivo temporal). Anota en el PR la tabla antes/después de tamaños.
- Los inputs del gate de hash ya incluyen los archivos del generador (`package.json:53-56`): la regeneración en CI/build sale sola.

**Verify**: tamaños nuevos ≈ −40–55% en home/printing; inspección visual sin diferencias perceptibles a tamaño de preview; `lint:images` exit 0.

### Step 3: Que el gate salte en CI

1. `preflight-hash.mjs`: para inputs DIRECTORIO, hashea contenido de archivo (stream, como los inputs archivo en `:50`) en vez de `mtimeMs:size`. Mantén el formato del archivo de estado si es posible; si el formato cambia, invalida la caché vieja a propósito (sube la versión del estado, no dejes un hash nuevo comparando contra estados viejos).
2. `category-og.mjs:649`: saltea el encode raster cuando el JPG existente ya corresponde al raster+template actual, espejando el chequeo de la ruta SVG (`:651`).
3. `category-og.mjs:722`: paraleliza el loop de categorías con el `runTasksBounded` ya usado en `gap-fill` (mismo helper, concurrencia = CPUs), conservando el orden de logs.
4. `static.yml`: agrega el restore de `reports/preflight-hashes` con la misma clave que `ci.yml:130`.

**Verify**: dos builds consecutivas (`npm run build:fast` no corre preflight; usa el paso OG directo `npm run images:og:categories` dos veces) — la segunda debe loguear skip del paso; `npm run ci:guardrails` no (es build completo): alcanza `lint:images` + `guardrails` verdes y la doble corrida del paso con skip.

## Test plan

- Nuevo: selección de pares del gap-fill con fixtures (Step 1).
- Existentes: `lint:images`, `guardrails:assets`, contratos de build que pinnean tamaños (si algún test de contrato pinnea bytes exactos de OG, actualízalo con la nueva medida y anota el cambio).

## Done criteria

- [x] Segunda corrida de `images:gap-fill` construye 0; conteo de productos solo-WebP en stock = 0 tras la generación (script de conteo del Step 0 en 0)
- [x] OG home/printing/categorías re-encodadas a q82–85 4:2:0 con tabla de tamaños antes/después en el PR e inspección visual registrada
- [x] Paso `images:og:categories` loguea skip en la segunda corrida consecutiva; `static.yml` restaura la caché de preflight
- [x] `lint:images`, `guardrails:assets`, suite raíz foco verdes; fila 300 en `plans/README.md`

## Resultado de ejecución (2026-12-25)

- **Step 0 (baseline)**: catálogo commiteado con 118 productos en stock con imagen
  local; 75 de ellos solo-WebP en los 5 anchos (375 pares AVIF faltantes). La
  corrida inicial de `images:gap-fill` construyó **0** (bug reproducido). El script
  itera todos los productos con `image_path` local (incluye `stock:false`), así que
  la generación real construyó **760 AVIF** para **152 productos** (152×5), no
  ~365; segunda corrida inmediata: **0 construidos**. Conteo final en stock:
  118 productos locales, **0 solo-WebP**, 0 AVIF/WebP faltantes.
- **Step 1 (`942b8667`)**: `selectMissingVariantPairs` enumera pares
  `(width, ext)` con `variantExists` inyectable; test
  `test/gap-fill-variants.test.js` con fixtures (WebP sí/AVIF no en un ancho,
  ninguno en otro, ambos en otro). Assets AVIF nuevos incluidos en el commit.
- **Step 2 (`4243bdb0`)**: `OG_JPG_QUALITY`/`HOME_OG_QUALITY` = **85** y
  `OG_CHROMA_SUBSAMPLING` = **`4:2:0`** centralizados en `constants.js` y usados
  en home/printing/category-og (incluidos helpers exportados). Regeneración con
  `--force` para re-encodear también las categorías sin override raster.

  | Asset | Antes (bytes) | Después (bytes) | Δ |
  | --- | ---: | ---: | ---: |
  | `home.og.jpg` | 599.504 | 249.431 | −58,4% |
  | `printing.og.jpg` | 524.847 | 220.537 | −58,0% |
  | 24 JPG categorías (total) | 3.213.523 | 2.036.893 | −36,6% |
  | `bebidas.og_v3.jpg` | 229.369 | 151.768 | −33,8% |
  | `cervezas.og_v3.jpg` | 247.105 | 146.291 | −40,8% |
  | `carnesyembutidos.og_v3.jpg` | 381.080 | 260.768 | −31,6% |
  | `vinos.og_v3.jpg` | 84.966 | 55.121 | −35,1% |

  Inspección visual lado a lado a tamaño preview (300 px, antes izquierda /
  después derecha) de home, printing y bebidas: sin artefactos perceptibles.
- **Step 3 (`0016c193`)**:
  - `preflight-hash.mjs`: HASH_VERSION=2, hash de contenido (stream) para
    archivos y directorios (mtime-only ya no invalida; cambio de bytes con
    mismo tamaño/mtime sí), estado con versión explícita y rehash post-comando
    para inputs auto-referenciales (`assets/images/og/categories`).
  - `category-og.mjs`: `encode_signature` en manifest + `forceByVersion` para
    re-encodear todas las categorías al cambiar calidad; `source_signature`
    (raster+sha+render+template+encode) y validación de `jpg.sha256` previo
    para saltar override raster; `dryRun` refleja el skip; `syncCategoryAssets`
    paralelizado con `runTasksBounded` (resultados en orden). `constants.js`
    añadido a los inputs de los pasos OG/logo en `package.json`; cache key
    ampliada y restore en `ci.yml`/`static.yml` (verify-dispatch y deploy).
  - Evidencia: `node tools/generate-category-og.mjs --sync` 1.ª corrida
    `changed:true` (solo manifest por campos nuevos, `jpg_changed:0`) y 2.ª
    `changed:false` (`jpg_changed:0`, ~0,10 s vs 0,68 s); `images:og:categories`
    dos veces desde estado limpio: la 2.ª loguea
    `[hash-gate] images-og-categories: inputs unchanged, skipping.`
  - Revisión con advisor: se incorporaron `constants.js` como input del gate,
    rehash post-comando, cache key ampliada y guarda de `jpg.sha256` previo.
- **Verificación final**: `npm run validate` exit 0 (root **94/643**, admin
  **133/1075**, MCP **5/52**, build, `check:plans`, `guardrails:assets` 0
  huérfanos / 1606 refs) y `npm run guardrails` OK (solo warnings de peso de
  imágenes >200 KB; `home.og.jpg` 244 KB y `printing.og.jpg` 215 KB quedan como
  warning, no error).

## STOP conditions

- La inspección visual de una OG re-encodada muestra artefactos visibles a tamaño de preview real: sube la calidad un escalón (85→88) y repite UNA vez; si sigue visible, STOP y reporta la muestra — no commitees OG degradadas.
- Hashear contenido de directorios cambia el formato del estado de preflight de forma que invalide cachés en CI sin aviso: sube la versión del estado explícitamente o STOP.
- El conteo real del Step 0 difiere masivamente del de la auditoría (p. ej. el catálogo ya fue re-generado): usa tu conteo, anota el desvío, y sigue — el fix de pares vale igual.

## Maintenance notes

- Regla: la selección de variantes faltantes se enumera por par (ancho, extensión), nunca por ancho con "alguno existe".
- Revisar en el PR: que los archivos AVIF nuevos queden referenciados (sin huérfanos) — `guardrails:assets` lo verifica; y el diff de tamaños OG.
- **Deferred:** unificar q50/q60 entre `sync-avif-assets.js` y el upload del admin — decisión del operador en el plan 312; mientras tanto cada pipeline conserva su constante documentada.
