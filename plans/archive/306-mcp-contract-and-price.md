# Plan 306: Contrato MCP generado (no espejado a mano) y precio efectivo con una sola fórmula por paquete

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- admin/business-mcp/src/types.ts admin/business-mcp/src/tools/catalog.ts admin/business-mcp/src/format.ts admin/business-mcp/src/adminClient.ts admin/content-manager/src/shared/schemas/product.ts admin/content-manager/src/web/api/products.ts admin/content-manager/scripts/generate-openapi-types.mjs astro-poc/src/lib/data-schemas.ts astro-poc/src/lib/catalog.ts astro-poc/src/scripts/storefront/cart-view.js astro-poc/src/scripts/storefront/storefront-state.ts admin/content-manager/src/web/app/components/ProductForm.tsx`

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (toca la superficie de tipos del MCP y seis sitios de cálculo; la aritmética no cambia)
- **Depends on**: Fase 1.5 del plan 296 (workspace commiteado y verde) — las piezas MCP de este plan no existen en `main` hasta entonces
- **Category**: tech-debt
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

El MCP re-deriva a mano el contrato del catálogo (tipos estructurales,
regexes, reglas de validación) en un paquete que deliberadamente "no
importa código" del admin, y la deriva ya ocurrió en tres reglas: el
`category` del MCP acepta paths que el schema canónico rechaza, y le
faltan `discount <= price` y la regla de compañía AVIF. Cada cambio de
campo seguirá siendo un edit en lockstep en 4–5 archivos entre dos
workspaces, fuera del contract test que ya existe para OpenAPI, y la
deriva se pagará como 400s en runtime de un agente local. En paralelo,
la fórmula del precio efectivo (`max(price - discount, 0)`) vive copiada
5–6 veces con tres estilos de guarda distintos — incluida una en el MCP
que ignora el `discounted_price` que el propio server le devuelve — y
cualquier cambio de semántica de descuentos exigirá cazar las seis.

## Current state

- `admin/business-mcp/src/types.ts:1` — comentario deliberado: tipos estructurales a mano, "este paquete no importa su código". `src/adminClient.ts:28` (`ProductQuery`) y `types.ts:60` (`ProductMutation`) duplican `admin/content-manager/src/web/api/products.ts:9,38`.
- Regexes copiadas: `admin/business-mcp/src/tools/catalog.ts:15-16` (`IMAGE_PATH`/`AVIF_PATH`) verbatim desde `admin/content-manager/src/shared/schemas/product.ts:64`. Deriva ya presente: MCP `category` es solo `min(1).max(50)` (`catalog.ts:41,57`) vs regex canónico seguro ante separadores (`product.ts:52`); al MCP le faltan el superRefine `discount <= price` (`product.ts:111`) y la regla de compañía AVIF (`product.ts:126`).
- Ya existe contrato generado y gateado: `admin/content-manager/src/web/api/__generated__/openapi.d.ts` (4.410 líneas, header en `scripts/generate-openapi-types.mjs`), con test de dirección inversa (plan 267). El storefront ya comparte schemas canónicos cross-workspace: `astro-poc/src/lib/data-schemas.ts:18`.
- Cuarta copia del mundo: `admin/business-mcp/test/fakes.ts:78` — `FakeAdmin implements AdminApi` de 420 líneas que re-deriva rev bumps, conflictos 409 (`:241`) y jobs instantáneos. Ningún test del MCP toca la app real (contraste: `admin/content-manager/test/integration/` levanta `createApp` real en repos temporales).
- Precio efectivo, copias verificadas: `astro-poc/src/lib/catalog.ts:424` `Math.max(price - discount, 0)`; `astro-poc/src/scripts/storefront/storefront-state.ts:130`; `cart-view.js:42` y `:142` (dos veces en el mismo archivo, con `(discount || 0)`); `admin/content-manager/src/web/app/components/ProductForm.tsx:26`; y la sexta, nueva: `admin/business-mcp/src/format.ts:12-14` recomputa `price - discount` ignorando el `discounted_price` declarado en su propio `types.ts:38` (el server ya lo calcula). Astro ya tiene `lib/formatting.ts` como hogar natural.

## Commands you will need

| Purpose       | Command                | Provenance | Expected on success |
| ------------- | ---------------------- | ---------- | ------------------- |
| MCP validate  | `npm run mcp:validate` | declared   | exit 0              |
| Admin tests   | `npm run admin:test`   | declared   | verde               |
| Suite raíz    | `npx vitest run`       | declared   | verde               |
| Typecheck all | `npm run typecheck`    | declared   | exit 0              |

## Scope

**In scope**:

- `admin/business-mcp/src/types.ts`, `src/tools/catalog.ts`, `src/adminClient.ts`, `src/format.ts`
- `admin/business-mcp/test/**` (contrato nuevo + integración real + ajustes del fake)
- `astro-poc/src/lib/catalog.ts`, `astro-poc/src/lib/formatting.ts`, `astro-poc/src/scripts/storefront/storefront-state.ts`, `astro-poc/src/scripts/storefront/cart-view.js`
- `admin/content-manager/src/web/app/components/ProductForm.tsx`

**Out of scope**:

- Mover el código del admin a un paquete compartido nuevo (workspace `packages/*`): fuera de alcance; se consume lo generado y lo canónico existente.
- Cambiar la semántica del precio efectivo (porcentajes, topes, redondeo): la fórmula es la misma, solo deja de estar copiada.
- El dominio de precios del plan 296 (costos/margen): `format.ts` sigue resumiendo precio público, nada privado entra aquí.

## Git workflow

- Branch: `advisor/306-mcp-contract-and-price`.
- Commits: `refactor(mcp): types from generated OpenAPI + canonical rules (plan 306)`, `test(mcp): real-admin contract integration (plan 306)`, `refactor(pricing): single effectivePrice helper per package (plan 306)`.

## Steps

### Step 0: Baseline y mapa del contrato generado

Fase 1.5 del 296 mergeada; `mcp:validate` verde. Lee `generate-openapi-types.mjs` (qué genera y desde dónde), confirma que `__generated__/openapi.d.ts` exporta los schemas de producto/query/mutation que el MCP necesita (grep por nombre), y revisa cómo importa el storefront schemas cross-workspace (`data-schemas.ts:18`) para espejar el mecanismo que ya funciona (alias/ruta relativa), no uno nuevo.

### Step 1: Tipos del MCP desde el contrato generado

- Reemplaza los tipos API-facing de `types.ts`/`adminClient.ts` (`ProductQuery`, `ProductMutation`, respuestas) por tipos derivados de `openapi.d.ts` (`components["schemas"]...` o los alias que el generado ya exporte — usa lo que el archivo ofrece, no inventes mapeos).
- Quedan a mano SOLO los tipos/tool-schemas propios del MCP (inputs de tools), marcados con un comentario corto que diga de qué schema canónico cuelga cada uno.
- Si importar el generado desde el paquete MCP rompe su build (rutas TS entre workspaces), STOP: la alternativa (generar un snapshot propio en el mensaje de error del STOP) es decisión del reviewer, no una improvisación del executor.

**Verify**: `mcp:typecheck` + `mcp:test` verdes; `grep -n "interface ProductQuery\|type ProductMutation" admin/business-mcp/src` → sin definiciones locales duplicadas.

### Step 2: Reglas de validación canónicas en las tools

Espeja en los schemas zod del MCP, copiando la lógica verbatim de `product.ts` (cita `file:line` canónico en un comentario por regla):

1. `category`: el regex de `product.ts:52` (reemplaza `min(1).max(50)`).
2. superRefine `discount <= price` (desde `:111`), aplicable donde el input trae ambos.
3. Regla de compañía AVIF (desde `:126`) en create/update según cómo el schema canónico la exprese para updates parciales (lee el schema entero antes; si exige el producto completo, aplícala solo donde el MCP tiene el producto fresco — `product_update` ya lee antes de escribir).

Test de contrato de comportamiento en `admin/business-mcp/test/` (tabla, sin importar código del admin): categoría con `/` ⇒ rechazo; `discount > price` ⇒ rechazo; update solo-AVIF sin webp resultante ⇒ rechazo según la regla canónica; casos válidos de control pasan.

**Verify**: tabla verde; los rechazos ocurren en el MCP antes de llamar al admin (assert sobre el fake: cero llamadas de escritura en los casos inválidos).

### Step 3: Una integración real MCP↔admin

Nuevo `admin/business-mcp/test/integration.test.ts`: levanta la app real del Content Manager (`createApp`, patrón de `admin/content-manager/test/integration/*` con repo temporal) en un puerto efímero, y conduce el `AdminClient` REAL: search → update con rev fresca → update forzando 409 (segunda escritura directa a la API intermedia que suba la rev) con el retry de `product_update` ⇒ ok → publish mínimo → `job_status` refleja el job real. Sin red externa, sin sleep fijo (poll con timeout como en los integration del admin).

El `FakeAdmin` no se borra (sigue siendo el fixture rápido del resto de la suite); esta integración es la red de deriva de contrato.

**Verify**: test verde y determinista en 3 corridas seguidas; tiempo de suite aceptable (si supera ~2× la suite unitaria del MCP, anota el costo en el PR en vez de esconderlo tras un skip).

### Step 4: Precio efectivo único por paquete

- **MCP**: `format.ts` usa `product.discounted_price` del server; el cálculo local queda solo como fallback si el campo viene ausente (tipos del Step 1 ya lo declaran). Test: producto con `discounted_price` del server distinto del cálculo local ⇒ el resumen muestra el del server.
- **Astro**: un helper en `astro-poc/src/lib/formatting.ts` (o el módulo que el Step 0 muestre como hogar de formateo ya usado por catalog/cart) consumido por `catalog.ts:424`, `storefront-state.ts:130` y ambas copias de `cart-view.js`. Respeta las fronteras de módulos existentes (el JS vanilla importa como ya importa hoy; no fuerces un barril nuevo).
- **Admin web**: helper local en el módulo de `ProductForm.tsx` o el util compartido de la web si existe (localízalo; si no hay hogar compartido, uno chico en `web/app/` junto a sus consumidores futuros, no un mega-util).
- La aritmética NO cambia: `Math.max(0, price - (discount ?? 0))` con las guardas que cada sitio ya toleraba (unifica a `?? 0` donde el tipo lo permite; donde el sitio recibía `discount: undefined` de JSON viejo, el helper lo absorbe).

**Verify**: `grep -rn "price - \|price - discount\|price-discount" astro-poc/src admin/content-manager/src/web admin/business-mcp/src` → solo dentro del helper de cada paquete (declara los 3 sitios permitidos en el PR); totales de tests existentes de cart/pricing verdes sin cambiar expectativas (si una expectativa golden cambia, STOP: la fórmula cambió sin querer).

## Test plan

- Nuevos: tabla de reglas canónicas (Step 2), integración real search→update(409)→publish→job_status (Step 3), precedencia de `discounted_price` del server (Step 4).
- Existentes como red: suites de cart/storefront-state/pricing de la raíz, web del admin, MCP completa.

## Done criteria

- [x] Tipos API del MCP derivados del generado; cero definiciones locales duplicadas de query/mutation
- [x] Las tres reglas canónicas (categoría, discount≤price, AVIF) rechazadas en el MCP con tests, sin llamar al admin
- [x] Integración real verde ×3 corridas; el FakeAdmin queda solo como fixture unitario
- [x] Un helper de precio efectivo por paquete; MCP prefiere `discounted_price`; goldens de totales intactos
- [x] `npm run typecheck` + suites raíz/admin/MCP verdes; fila 306 en `plans/README.md`

## Resultado de ejecución (2026-12-26)

- **Contrato derivado** (`224f0312`): `admin/business-mcp/src/types.ts` deriva
  `Product`/`ProductResponse`/`ProductsPage`/`ProductListQuery`/`ProductPatch`/
  `ProductCreatePayload`/`ProductWriteResponse` y respuestas de bootstrap,
  categorías, jobs, history, change-sets, bulk/batch/delete del snapshot
  `admin/content-manager/src/web/api/__generated__/openapi.d.ts`. Para que el
  contrato diga la verdad se precisaron en `openapi.ts` las respuestas runtime
  de `GET /products` (`items/limit`), `GET /products/{id}`
  (`discounted_price`/`discount_percentage`), bulk preview/apply, batch-update,
  DELETE producto, `/history` y `/jobs/{id}`, y se regeneró el snapshot con
  `npm run codegen:openapi` (openapi-typescript 7.13.0). Solo quedan
  estructurales `HealthResponse` (ruta ausente del OpenAPI) y
  `GitStatusResponse`/`PublicationPreviewResponse` (el OpenAPI las declara
  `Record<string, unknown>`). `admin/business-mcp/tsconfig.test.json` habilita
  `allowImportingTsExtensions` + `rootDir: "../.."` para tipar el test cruzado.
- **Reglas canónicas** (`224f0312`): `category` con regex de `product.ts:53`,
  superRefine `discount <= price` (`product.ts:118`) y compañía AVIF
  (`product.ts:28-34,132`) en create/update; en update la regla AVIF y el
  descuento se evalúan sobre el producto fresco + patch (`product_update` ya
  leía antes de escribir, sin lectura extra). Tabla de 23 casos en
  `test/canonicalRules.test.ts` con fakes: rechazos sin llamadas de escritura
  (y sin `getProduct` cuando el rechazo es de schema).
- **Integración real** (`b61bc766`): `test/integration.test.ts` levanta
  `createApp` real en repo temporal/puerto efímero, usa el `AdminClient` real y
  recorre search → update con rev fresca → 409 provocado por una escritura
  directa intermedia → retry con `retried: true` → `publish` mínimo → poll de
  `job_status` hasta `completed` (commit verificado con `git log`/`git show`).
  Verde ×3 corridas (0.73/0.77/0.78 s el archivo); suite MCP completa ~0.96 s
  (94 tests), coste anotado en el PR. `FakeAdmin` sigue como fixture unitario.
- **Precio efectivo** (`e3cb670b` y helper MCP en `224f0312`): un helper por
  paquete — MCP `format.ts` prefiere `discounted_price` del server con fallback
  local (test de precedencia incluido); Astro `lib/formatting.ts
  effectivePrice` consumido por `catalog.ts`, `product-card-helpers.ts`,
  `storefront-state.ts`, `cart-view.js` (2) y `order-submit.js` (2); admin web
  `web/app/pricing.ts` consumido por `ProductForm`, `ProductList`,
  `ProductInspector`, `CommandPalette` y `ProductPicker`. Se ampliaron los
  sitios listados en el plan porque el grep de verificación detectó copias
  adicionales; quedan solo comparadores de orden (`a.price - b.price`) y un
  comentario en `storefront.js`, no aritmética de precio efectivo. Aritmética
  y goldens intactos (tests de cart/order/totales verdes).
- **Verificación**: `npm run mcp:validate` (lint/typecheck 94 tests/build),
  `npm test` (raíz + admin 134 archivos/1078 tests + MCP 94), `npm run
  typecheck` (Astro/admin/MCP/E2E), `npm run lint` (0 errors),
  `npm run build:fast` y `npm run admin:build` verdes; `check-plan-archive`
  OK.

## STOP conditions

- Importar `openapi.d.ts` desde el paquete MCP rompe su build por rutas entre workspaces y no hay alias de la casa reutilizable (el del storefront): STOP con el error y el intento hecho.
- La regla AVIF canónica exige el producto completo y `product_update` no puede evaluarla con updates parciales sin una lectura extra que cambie su contrato: STOP y reporta el diseño mínimo que sí la cubre.
- Un golden de totales cambia tras unificar helpers: la aritmética se movió — vuelve atrás, no actualices el golden.

## Maintenance notes

- Regla: el contrato del catálogo tiene UNA fuente generada (OpenAPI del admin) y las reglas UNA fuente canónica (`product.ts`); el MCP consume ambas y testea comportamiento, no identidad de archivos.
- Revisar en el PR: que ningún tipo "propio del MCP" haya quedado disfrazado de API-facing, y que los tres helpers de precio no diverjan en guardas ante `discount` ausente.
- **Deferred:** extraer un paquete compartido `packages/catalog-contract` — solo si un tercer consumidor (p. ej. el dominio de precios del plan 296 Fase 2) lo necesita; hoy el generado + schemas canónicos alcanzan.
