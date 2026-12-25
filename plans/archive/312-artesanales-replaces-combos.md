# Plan 312: Sección Artesanales reemplaza a Combos (storefront)

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` y, al marcar DONE, mueve este
> archivo a `plans/archive/` en el mismo commit (`git mv`).
>
> **Decisiones del operador (2026-12-13, revisadas con advisor)**:
> (1) los artesanales son productos **reales vendibles** (precio/stock/
> carrito WhatsApp), precios provisorios editables en el admin:
> mayonesa casera 250 g $3.500, nata 250 g $3.000, crema para dip de
> queso crema 200 g $3.500; (2) **categoría nativa** `Artesanales`
> (slug `artesanal`) en vez de colección curada por referencias —
> elimina el schema nuevo y la falla silenciosa por renombre;
> (3) página `/artesanal/` automática vía `[category].astro` + redirect
> desde `/combos/`; (4) sin banda oscura: strip claro estándar;
> (5) Casa Bea = **banner full-width bajo el strip** en la home (un tile
> al final del strip quedaría oculto tras el swipe en mobile);
> (6) retiro **solo del storefront** — el motor de bundles del admin
> queda dormido (limpieza = plan futuro); (7) fotos reales antes de
> anunciar: Combos murió sin fotos ni ahorro visible (el JSON no tenía
> `bundlePrice`, así que el badge de ahorro nunca se renderizó) — no
> repetir el error. Pendiente del operador: producción real y aspecto
> sanitario/etiquetado de la mayonesa casera antes de publicar precios.

> **Drift check (run first)**: `git diff --stat HEAD -- astro-poc/src/pages/combos.astro astro-poc/src/pages/index.astro astro-poc/src/components/HomeBundlesSection.astro astro-poc/src/lib/catalog.ts astro-poc/src/data/storefront-experience.json data/product_data.json data/category_registry.json astro-poc/astro.config.mjs`

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MEDIUM — toca taxonomía, catálogo autoritativo, home y una
  ruta pública. El motor bundles/admin no se toca: rollback = revert acotado.
- **Depends on**: none (313 depende de este patrón ya implementado)
- **Category**: storefront/catalog
- **Planned at**: commit `a347be6d`, 2026-12-13 (working tree con planes 296–311 sin commitear: no tocarlos; commitear solo archivos de este plan)

## Why this matters

Los combos nunca se venden: sin fotos y sin ahorro visible, ocupan la
banda final de la home, una página propia y un link en el footer. En su
lugar, el operador prepara cosas caseras reales. Artesanales pone esos
productos vendibles donde estaba Combos (vía categoría nativa, con strip
en home, página, buscador y navegación gratis) y suma cross-selling a
Casa Bea (casabea.cl, roles de canela en Macul).

## Current state

- Combos vive en: `combos.astro`, sección en `index.astro:204-216`
  (chip `:60`, `getStorefrontBundles`), `HomeBundlesSection.astro`,
  estilos `#home-section-combos`/`.bundle-card*` en
  `storefront-refinement.css:583-677` y `global.css` (base :621-694,
  responsive :2117/:2746, `.home-layout__bundles{order:6}` :188),
  scroll-margin en `CategoryAnchorBar.astro:111`, footer
  (`BaseLayout.astro:163`), fallback `'/combos/'` (`dom-handlers.js:162`).
- Categoría nativa: entry en `data/category_registry.json` (fuente) →
  `npm run categories:sync` genera `data/categories.json`;
  `sync-data.mjs` la proyecta a `astro-poc/src/data/categories.json`.
  La página `[category].astro` + `getCategoryRouteParams` genera
  `/<slug>/` automática; OG por categoría vía preflight
  (`config/category_og_icon_map.json:slug_map`, default `shapes`).
- Home strips: `primaryCategories` (experience) en orden de lista;
  `ProductCardStrip` tiene botón Agregar (no es solo browse).
- Redirect Astro verificado (advisor): genera `dist/combos/index.html`
  con `noindex`, fuera de `sitemap-0.xml`; falta assert de regresión.
- `image_path: ""` es válido y cae a placeholder
  (`catalog.ts:82,187`) — estado build/dev, no de lanzamiento.
- Tests con combos: `ver-combos-nav.spec.ts` (el primer test, de
  búsqueda, es ajeno a Combos: **preservarlo** al renombrar),
  `parity-smoke.spec.ts:25-40`, `footer-layout.spec.ts:5`,
  `storefront.dom-handlers.spec.js:210-217`.
- Copy: `test/catalog-copy-quality.spec.js` prohíbe adjetivos
  promocionales; descripciones sin "usos sugeridos" vacíos.

## Commands you will need

| Purpose             | Command (desde raíz)                                                                                                                                                               | Expected on success                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Sync categorías     | `npm run validate:categories`                                                                                                                                                      | exit 0; registry y legacy en sync                           |
| Build rápido        | `npm run build:fast`                                                                                                                                                               | `dist/artesanal/index.html` existe; `dist/combos/` redirige |
| Tests               | `npm test`                                                                                                                                                                         | verde                                                       |
| Lint/tipos          | `npm run lint` + `npm run typecheck`                                                                                                                                               | verde                                                       |
| Guardrails catálogo | `npm run guardrails:assets`                                                                                                                                                        | exit 0                                                      |
| E2E afectado        | tras build:fast, `PLAYWRIGHT_SKIP_BUILD=1 npm run test:e2e -- test/e2e-astro/ver-artesanales-nav.spec.ts test/e2e-astro/parity-smoke.spec.ts test/e2e-astro/footer-layout.spec.ts` | verde                                                       |

## Scope

**In scope**:

- Categoría `Artesanales` (slug `artesanal`, grupo `alimentos`,
  `sort_order` tras Lácteos) en `data/category_registry.json` + sync;
  ícono en `slug_map` (verificar nombre lucide existente; si no, default).
- 3 productos en `data/product_data.json` con `category: "Artesanales"`.
- `primaryCategories` += `"Artesanales"` al final (experience JSON).
- Componente `CasaBeaBanner.astro`: banner full-width tras el strip
  Artesanales en home, único link externo con UTM
  `utm_source=elrincondeebano.com&utm_medium=referral&utm_campaign=artesanales`,
  `target=_blank rel=noopener noreferrer`, aria-label de pestaña nueva.
- `redirects: { '/combos/': '/artesanal/' }` en `astro.config.mjs`.
- Retiro storefront de Combos: `combos.astro`, `HomeBundlesSection.astro`,
  CSS de combos en refinement y global (incl. `order:6` y responsive de
  `.bundle-grid`), clase en `CategoryAnchorBar`, chip/imports en index,
  footer y fallback hero → `/artesanal/`.
- Tests: unit de categoría (3 productos, precio>0), e2e renombrado
  conservando el test de búsqueda, parity-smoke, footer-layout,
  dom-handlers, assert de sitemap (artesanal sí, combos no).
- `README.md:121` rutas públicas; fila 312 en `plans/README.md`.

**Out of scope**:

- Motor bundles del admin (API/UI/datos/`getStorefrontBundles`/carrito
  `data-bundle-payload`): dormido. Retiro con trigger en DEFERRALS.
- Card Casa Bea en la página de categoría (componente genérico: no
  special-casear), sabores del dip, categoría en buscador-excluido.
- Planes 296–311 sin commitear del working tree.

## Steps

### Step 0: Baseline

Tests afectados verdes o anotar rojos preexistentes (`catalog-queries`,
`dom-handlers`). Confirmar que `.bundle-*` no se usa fuera de Combos.

### Step 1: Taxonomía + datos

1. Entry en `data/category_registry.json`:
   `{id:"artesanal", key:"Artesanales", slug:"artesanal",
display_name:{default:"Artesanales"}, nav_group:"alimentos",
active:true, sort_order:<sig. tras Lácteos>, description:"Explora
nuestra selección de preparaciones artesanales en El Rincón de Ébano.",
subcategories:[]}`.
2. `npm run validate:categories` (sync + registry válido).
3. Ícono: agregar `artesanal` a `slug_map` en
   `config/category_og_icon_map.json` con un nombre lucide que exista en
   el set descargado (`assets/images/og/icons`); si no hay seguro, omitir
   (default `shapes`) y anotarlo.
4. Productos en `data/product_data.json` (rev catálogo +1):
   - `Artesanal • Mayonesa casera` — "Pote de 250 g" — $3.500
   - `Artesanal • Nata` — "Pote de 250 g de nata cremosa" — $3.000
     (el nombre/descripción evitan prometer usos; "para arepas" va en
     el copy de la sección, no en el dato de producto)
   - `Artesanal • Crema para dip de queso crema` — "Pote de 200 g,
     base de queso crema" — $3.500
     Campos: `discount 0`, `stock true`, `image_path ""`,
     `image_avif_path ""`, `order` = máx+1/+2/+3, `is_archived false`,
     `rev 1`, `id p-<12 hex>`, `field_last_modified` mínimo válido.
5. Experience: `"Artesanales"` al final de `home.primaryCategories`.

**Verify**: `npm run build:fast` exit 0 (sync valida categoría conocida);
`dist/artesanal/index.html` contiene los 3 nombres;
`npm run guardrails:assets` exit 0.

### Step 2: Home + banner + redirect

1. `index.astro`: quitar import/uso de `HomeBundlesSection`,
   `getStorefrontBundles` y el chip de Combos. En el map de
   `catalogStrips`, tras el `CategoryStrip` de Artesanales renderizar
   `<CasaBeaBanner />` (fragmento por item).
2. `CasaBeaBanner.astro`: eyebrow "También hecho a mano", título
   "Roles de canela · Casa Bea", texto "Masas horneadas el mismo día en
   Macul; delivery en Macul, Ñuñoa y Providencia", CTA
   "Ver en casabea.cl ↗". Estilo propio acotado, full-width del contenedor.
3. `astro.config.mjs`: `redirects: { '/combos/': '/artesanal/' }`.
4. Footer (`BaseLayout.astro:163`) → `/artesanal/` "Artesanales";
   `dom-handlers.js:162` fallback → `'/artesanal/'`.

**Verify**: `npm run build:fast`; home contiene `home-section-artesanal`
y el banner con `casabea.cl`; `dist/combos/index.html` redirige;
sitemap sin `/combos/` y con `/artesanal/` (grep en
`dist/sitemap-0.xml`); `npm run lint` verde.

### Step 3: Retiro de Combos

1. Borrar `astro-poc/src/pages/combos.astro` y
   `components/HomeBundlesSection.astro`.
2. `storefront-refinement.css`: fuera el bloque
   `#home-section-combos` completo (:583-677), la regla responsive
   `#home-section-combos` (:906), `.bundle-card` del grupo
   reduced-motion (:934) y `.bundle-card__meta` del grupo tabular (:82).
3. `global.css`: fuera `.home-layout__bundles` (:188), `.bundle-card__action`
   de los grupos (:304, :2240) y el bloque `.bundle-grid`/`.bundle-card*`
   (:621-694, :2117, :2746). Verificar con grep que no queda ningún
   selector `.bundle-` ni referencia a combos en CSS.
4. `CategoryAnchorBar.astro:111`: fuera `:global(.home-layout__bundles)`
   (el strip Artesanales ya cae en `.home-layout__catalog section`).
5. `README.md:121`: `/combos/` → `/artesanal/`.

**Verify**: `grep -rn "combo" astro-poc/src --include="*.astro" --include="*.css" --include="*.js"`
solo matches en comentarios históricos o código dormido del carrito
(`data-bundle-payload` en dom-handlers se conserva: es el motor dormido);
`npm run build:fast` + `npm run lint` verdes.

### Step 4: Tests

1. Unit raíz (suite viva de catálogo): `getProductsByCategory('Artesanales')`
   = 3 items con precio>0; `getHomePrimaryCategories()` incluye Artesanales.
2. `git mv ver-combos-nav.spec.ts → ver-artesanales-nav.spec.ts`:
   conservar intacto el test de búsqueda; adaptar el resto: strip
   `#home-section-artesanal` con 3 strip-cards, banner Casa Bea visible
   con href/target correctos, "Ver todo" navega a `/artesanal/` (#category-heading),
   agregar un artesanal abre el carrito, `/combos/` redirige a
   `/artesanal/`, sitemap con artesanal y sin combos (vía `page.request`).
3. `parity-smoke`: el click va al "Ver todo" del strip Artesanales →
   `/artesanal/` con `#category-heading` visible.
4. `footer-layout`: ruta `/combos/` → `/artesanal/`.
   `dom-handlers.spec`: fallback `'/artesanal/'`.

**Verify**: `npm test` verde; e2e de los 3 archivos con
`PLAYWRIGHT_SKIP_BUILD=1` verde; typecheck/lint verdes.

### Step 5: Cierre

- Fila 312 en `plans/README.md`; DONE → `git mv` a `plans/archive/` en el
  mismo commit. Sugeridos:
  `feat(catalog): categoría Artesanales y 3 productos (plan 312)`,
  `feat(storefront): Artesanales reemplaza a Combos (plan 312)`,
  `test(e2e): navegación de Artesanales (plan 312)`.
- Constancia en `docs/operations/DEFERRALS.md` del retiro del motor
  bundles con trigger observable.
- Rollback: `git revert` de esos commits.

**Verify final**: `npm run validate` verde.

## Test plan

- Unit: categoría Artesanales resuelve 3 productos; primaryCategories la incluye.
- E2E: strip en home, banner externo, navegación a `/artesanal/`,
  add-to-cart, redirect `/combos/`, sitemap correcto, test de búsqueda preservado.
- Regresión: suites de catálogo/carrito/bundles dormidos verdes;
  `check:e2e-selectors` verde.

## Done criteria

- [x] Categoría Artesanales sincronizada (`validate:categories` verde) y 3 productos vendibles con precios acordados; `guardrails:assets` verde.
- [x] Home muestra strip Artesanales + banner Casa Bea; `/artesanal/` sirve la página de categoría; `/combos/` redirige y no está en el sitemap.
- [x] Sin referencias vivas a Combos en src del storefront (grep del Step 3).
- [x] `npm run validate` verde; fila 312 en README de planes; DEFERRALS actualizado; plan archivado al DONE.

## Resultado de ejecución (2026-12-25)

- Implementación ya presente en `1c332395` (categoría nativa `Artesanales`/`artesanal`,
  productos, strip home, banner Casa Bea, redirect `/combos/` → `/artesanal/`, retiro de
  Combos del storefront y tests) y `2a4d4b85` (imágenes de los 3 productos).
- Ícono OG: se omitió `artesanal` de `slug_map` (el set descargado no trae un ícono lucide
  seguro para preparaciones caseras); usa el default `shapes`, como permite el plan.
- Verificación en worktree limpio (`9be3df1b`): `npm run validate` exit 0 (lint, typecheck,
  build, root vitest, admin 1075, mcp 52, `check:plans`, `guardrails:assets` 0 huérfanos);
  `ver-artesanales-nav.spec.ts`, `parity-smoke.spec.ts`, `footer-layout.spec.ts` verdes
  (19 E2E junto a Al Mayor); `dist/combos/index.html` redirige con `noindex` y el sitemap
  contiene `/artesanal/` sin `/combos/`.
- El operador actualizó precios/descripciones de los 3 artesanales desde el admin en su
  working tree local (cambio sin commitear, ajeno a este cierre; no se tocó).

## STOP conditions

- El sync de categorías exige campos que el Step 1 no contempla o
  sobreescribe entries del working tree (296–311): STOP y reportar.
- El redirect de Astro deja `/combos/` en el sitemap (contradice lo
  verificado por el advisor): STOP, no improvisar página manual.
- `guardrails:assets` exige imagen real por producto: STOP; no
  reutilizar la foto de otro producto.
- La página de categoría no genera `/artesanal/` desde el slug: STOP y
  reportar antes de crear página dedicada.

## Maintenance notes

- Precios provisorios y fotos placeholder: el operador los ajusta en el
  Content Manager y sube fotos reales (con AVIF) antes de anunciar.
  Sin foto real, Artesanales corre el riesgo documentado de Combos.
- **Deferred (trigger)**: retiro completo del motor bundles (admin
  API/UI/datos/`getStorefrontBundles()`), reabrir si Artesanales vende
  un ciclo o el operador confirma que Combos no vuelve.
- Si casabea.cl cambia de URL, el fix es `CasaBeaBanner.astro` (una línea).
