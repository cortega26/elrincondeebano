# Plan 314: Hub «Alcoholes» + subnavegación entre categorías de alcohol

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado. STOP
> conditions: detente y reporta, no improvises. Al terminar, actualiza
> la fila en `plans/README.md` y, al marcar DONE, `git mv` este archivo
> a `plans/archive/` en el mismo commit.
>
> **Decisiones del operador (2026-12-13)**: (1) el hub cubre Cervezas,
> Vinos, Espumantes, **Piscos y Rones** (Rones no existe en el catálogo:
> se crea la categoría, hoy vacía, para que aparezca en hub/dropdown/
> subnavegación como «pronto»); (2) nota de 18+ autorizada, redacción
> del executor; (3) hub **`noindex`** (`noindex, follow`, fuera del
> sitemap, igual que las rutas `/c/...`); (4) **sin link en el footer**
> ni en la home: la exclusión de alcohol de la home/buscador es
> intencional y se preserva; (5) **corrección del operador
> (2026-12-13)**: las ÚNICAS páginas que enlazan/muestran alcohol son
> las propias páginas de alcohol (hub + categorías del grupo) — el
> dropdown Alcohol del navbar se suprime en todo lo demás, incluida la
> 404, vía `showAlcoholNav` en `BaseLayout` (default false).

> **Drift check (run first)**: `git diff --stat HEAD -- astro-poc/src/components/CategoryCatalogPage.astro astro-poc/src/components/Navbar.astro astro-poc/src/lib/catalog.ts data/category_registry.json`

## Status

- **Priority**: P3
- **Effort**: S
- **Risk**: LOW — superficie nueva + render condicional en páginas de
  categoría. Sin datos de productos; home y buscador intactos.
- **Depends on**: none (cómodo tras 312/313)
- **Category**: storefront/navigation
- **Planned at**: commit `a347be6d`, 2026-12-13
- **Estado**: DONE — 2026-12-25 (`1c332395`, `231e6b1d`, `f2d39109`)

## Why this matters

Desde la home el alcohol no se ofrece (decisión vigente), pero quien ya
está navegando categorías no tiene un lugar «central» de alcoholes ni
puede saltar de Cervezas a Vinos sin volver al dropdown. El hub
`/alcoholes/` + chips entre categorías cierra ese circuito sin abrir la
home.

## Current state

- Grupo `alcohol` en `data/category_registry.json`: Cervezas (12 en
  stock), Vinos (13), Espumantes (4), Piscos (3). Rones: no existe.
- Exclusiones vigentes: nav de home filtra el grupo
  (`BaseLayout.astro:68`), buscador excluye el grupo
  (`catalog.ts:431` `SEARCH_EXCLUDED_NAV_GROUPS`), home strips salen de
  `primaryCategories` (sin categorías de alcohol).
- `CategoryCatalogPage.astro` es la plantilla de todas las categorías:
  intro + `CatalogControls` + `ProductGrid`; breadcrumb Inicio/categoría.
- `Navbar.astro:77-95`: dropdown por grupo con un ítem por categoría
  (`modernPath`); en home el grupo alcohol ni se renderiza.
- OG por categoría: `getCategoryOgImageUrl(slug)` (seo.ts:257) →
  `/assets/images/og/categories/<slug>.og_v3.jpg`, generadas en preflight.
- `noindex` previo: rutas `/c/<cat>/` y legacy llevan
  `robots="noindex, follow"` y `postbuild-sitemap.mjs` las filtra.

## Scope

**In scope**:

- Categoría **Rones** en registry (`key:"Rones"`, slug `rones`, grupo
  `alcohol`, `sort_order` tras Piscos) + `validate:categories`.
  Sin productos: la página muestra el estado vacío existente; hub y
  subnav la rotulan «Pronto».
- Helpers en `catalog.ts`: `getAlcoholCategories()` (desde
  `getNavigationGroups()`, grupo `alcohol`) y
  `getCategoryNavGroupId(key)`.
- `AlcoholSubnav.astro`: nav con `Alcoholes` (href `/alcoholes/`) +
  una chip por categoría del grupo, `aria-current="page"` en la actual.
  Data-driven: una categoría nueva del grupo entra sola.
- `alcoholes.astro`: H1 «Alcoholes», intro con nota 18+ («Venta
  reservada a mayores de 18 años. Confirmamos cada pedido por WhatsApp
  antes de cerrar la compra.»), `AlcoholSubnav` (sin actual), cards por
  categoría (OG de categoría, nombre, conteo en stock o «Pronto» si es
  0, link estirado a la categoría). `robots="noindex, follow"`.
- `CategoryCatalogPage.astro`: si `getCategoryNavGroupId === 'alcohol'`,
  renderizar `AlcoholSubnav` bajo el intro y breadcrumb
  Inicio / Alcoholes / <Categoría>. Para el resto, sin cambios.
- `Navbar.astro`: primer ítem «Alcoholes» (`/alcoholes/`) solo en el
  dropdown del grupo `alcohol` (en home el grupo no se renderiza:
  exclusión intacta). Sin link en footer.
- Tests: unit (helper incluye las 5 categorías; grupo de Cervezas es
  alcohol, el de Despensa no) y e2e `ver-alcoholes.spec.ts` (hub con 5
  cards y meta noindex; salto Cervezas→Vinos→hub por chips; home sin
  links a `/alcoholes/`; sitemap sin `/alcoholes/`).

**Out of scope**:

- Age-gate/interstitial, cambios en exclusión de home/buscador, link en
  footer, productos de ron (los agrega el operador por admin cuando
  corresponda), OG propio sin default de preflight.

## Steps

### Step 0: Baseline

Tests de categoría/home verdes o anotar rojos. Confirmar conteos en
stock por categoría de alcohol en `data/product_data.json`.

### Step 1: Categoría Rones

Entry en `data/category_registry.json` tras Piscos
(`sort_order` siguiente libre del grupo) + `npm run validate:categories`.

**Verify**: registry OK (25 categorías); `dist/rones/index.html` existe
tras build y muestra el estado vacío.

### Step 2: Helpers + subnavegación

1. `getAlcoholCategories()` y `getCategoryNavGroupId()` en `catalog.ts`,
   junto a los helpers de navegación existentes.
2. `AlcoholSubnav.astro` (props: `currentKey?: string`): `<nav
aria-label="Bebidas alcohólicas">` con lista; primer ítem
   `Alcoholes` → `/alcoholes/` (`aria-current="page"` si no hay
   `currentKey`); luego chip por categoría (`modernPath`), activa si
   `category.key === currentKey`.

**Verify**: typecheck verde; unit del Step 4 antes de seguir si se
adelanta (orden libre, pero el helper manda).

### Step 3: Hub + wiring

1. `alcoholes.astro`: patrón SEO de `impresiones.astro` con
   `robots="noindex, follow"` y `canonicalPath="/alcoholes/"`;
   breadcrumb Inicio/Alcoholes; cards con
   `getCategoryOgImageUrl(slug)`, conteo `getProductsByCategory(key).length`
   (`>0` → «N productos»; `0` → «Pronto — estamos sumando esta categoría»).
2. `CategoryCatalogPage.astro`: import + render condicional de
   `AlcoholSubnav` tras el `<p class="category-summary">` y breadcrumb
   condicional (solo grupo alcohol).
3. `Navbar.astro`: ítem inicial «Alcoholes» si `group.id === 'alcohol'`.

**Verify**: `npm run build:fast`; hub con 5 cards, meta robots noindex;
`/cervezas/` muestra chips con Cervezas activa; home sin `/alcoholes/`
(grep en dist); sitemap sin `/alcoholes/`.

### Step 4: Tests + cierre

1. Unit en `test/catalog-queries.spec.js`.
2. E2E `test/e2e-astro/ver-alcoholes.spec.ts` como en Scope.
3. Fila 314 en `plans/README.md`; DONE → `git mv` a `archive/` en el
   mismo commit. Sugerido: `feat(storefront): hub Alcoholes y subnav (plan 314)`.
4. Rollback: `git revert` del commit (la categoría Rones vuelve con el revert).

**Verify final**: `npm run validate` verde (salvo rojos preexistentes
anotados: lint root sobre `vendor/`).

## Test plan

- Unit: `getAlcoholCategories` (5 keys esperadas hoy) y
  `getCategoryNavGroupId` alcohol vs no-alcohol.
- E2E: hub, salto entre categorías, exclusión en home, noindex + sitemap.
- Regresión: parity-smoke (rutas de categoría), suites de categoría.

## Done criteria

- [x] `/alcoholes/` noindex con 5 cards (Rones «Pronto») y nota 18+.
- [x] Páginas de alcohol con subnavegación y breadcrumb con Alcoholes; resto de categorías sin cambios visuales.
- [x] Home, buscador y footer sin alcohol (verificado en dist y e2e).
- [x] Fila 314 en README de planes; plan archivado al DONE.

## Resultado de ejecución (2026-12-25)

- Implementación ya presente en `1c332395` (hub/subnav/dropdown + categoría Rones) y
  `231e6b1d` (alcohol solo enlazado desde sus páginas).
- Ajuste de test: `f2d39109` alinea el E2E al `display_name` real de la categoría
  (`Rones y Whiskies`) en vez del literal corto `Rones`; el hub la muestra con su nombre
  real y el estado «Pronto» porque no tiene productos.
- Verificación: `npm run validate:categories` OK (24 categorías vigentes y 206 productos;
  Combos ya retirada por el plan 312, Rones presente en grupo alcohol);
  `npm run build:fast` exit 0; `npx vitest run test/catalog-queries.spec.js` 37/37;
  `ver-alcoholes.spec.ts` 6/6 (hub noindex 5 cards + nota 18+, chips Cervezas→Vinos→hub,
  resto sin subnav/dropdown, home y 404 sin alcohol, sitemap sin `/alcoholes/`).
- Nota: `guardrails:assets` falla en checkout limpio de `4ecceabc` por assets
  `assets/images/artesanales/*-v2.*` huérfanos (cambio de fotos de catálogo ajeno a este
  plan); se registra aparte para limpieza antes de publicar `main`.

## STOP conditions

- `validate:categories` exige productos para una categoría activa (no
  debería): STOP; alternativa a aprobar = categoría inactiva + card
  «Pronto» hardcodeada en el hub (no improvisar).
- El hub entra al sitemap pese al `noindex` (contradice el patrón
  `/c/...`): STOP y reportar.
- Tocar la exclusión de home/buscador para que algo «se vea»: STOP,
  está fuera de scope por decisión del operador.

## Maintenance notes

- Todo es data-driven desde el nav group: categorías nuevas de alcohol
  aparecen en hub, subnav y dropdown sin código nuevo.
- Cuando el operador cargue rones por admin, la card pasa sola de
  «Pronto» a su conteo real; la OG `rones.og_v3.jpg` ya nace del default
  de preflight.
