# Plan 309: Señal de tests honesta — fuera `networkidle`, fuera la aserción vacua, mutation sobre el camino de dinero

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- test/e2e-astro playwright.astro.config.ts admin/content-manager/test/integration/observability.test.ts stryker.conf.mjs AGENTS.md`

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (tocar ~86 sitios de espera E2E puede introducir carreras si se hace en masa; por eso es spec-por-spec)
- **Depends on**: none (el Step 1 de mutation asume el golden de WhatsApp del plan 293, ya mergeado)
- **Category**: tests
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

La suite es fuerte en conteo (~583 tests raíz + ~920 admin) pero tres
señales mienten por omisión: (1) 86 esperas `waitUntil: 'networkidle'`
en los E2E del storefront — la fuente clásica de flakes en un sitio con
service worker que precachea, combinada con `retries: 1` que convierte
cada primera corrida fallida en verde silencioso; (2) un test de
observabilidad llamado "500s are correlated in the log" que asserta un
404 y termina con `expect(true).toBe(true)`, el patrón exacto que el
plan 293 eliminó en el resto de la suite; (3) el mutation testing sigue
congelado en 3 archivos de 2026 con baseline de 55,74% sin volver a
medirse, mientras el módulo de mayor churn (`storefront.js`) y la
matemática de precios de impresión nunca fueron mutados. Y hay un
snapshot visual huérfano (PNG sin ningún `toHaveScreenshot`) de una
verificación abandonada a mitad del revamp.

## Current state

- **E2E networkidle**: 86 ocurrencias de `waitUntil: 'networkidle'` en `test/e2e-astro/*.spec.ts` (conteo de la auditoría; `cart-ux.spec.ts` ×12, `storage-contract.spec.ts` ×28). `playwright.astro.config.ts:12-14`: `fullyParallel: false, retries: 1`. La alternativa determinista ya vive en el repo: `waitForReady` vía `__APP_READY__` (`test/e2e-astro/notify-when-back.spec.ts:5-7`) y esperas por estado con `expect.poll` (mismo archivo `:96-98`). Snapshot huérfano: `test/e2e-astro/mobile-home-ux.spec.ts-snapshots/mobile-cart-offcanvas-390x844-…png` con CERO `toHaveScreenshot` en toda la suite.
- **Test vacuo**: `admin/content-manager/test/integration/observability.test.ts:17` — el primer test ("500s are correlated in the log") en realidad asserta un 404 (`:41-42`), cierra la app y termina con `expect(true).toBe(true)` (`:45`) sin inspeccionar las `lines` capturadas. La correlación real de 500 sí la cubre el segundo test (`:51-80`).
- **Mutation**: `stryker.conf.mjs:18-22` muta solo `cart-view.js`, `order-submit.js`, `storefront-state.ts`. Baseline documentada en `AGENTS.md`: 55,74% global, `storefront-state.ts` 90,91% — los dos archivos del camino WhatsApp (el de ingresos) quedan implícitamente muy por debajo. Cero referencias a Stryker en `.github/workflows/` (opt-in local, `package.json:70`). Fuera de alcance histórico: `astro-poc/src/scripts/printing-quote.js` (matemática de dinero, bien testeada en `test/printing-pricing.spec.js`, nunca mutada) y `storefront.js` (1.474 líneas, 16 commits en 90 días antes de la auditoría: el mayor churn del repo).
- **No confundir**: el sleep fijo de `publication.test.ts:350` SÍ fue inspeccionado y es polling acotado (50×100 ms esperando estado terminal), no práctica ciega: no se toca.

## Commands you will need

| Purpose          | Command                                                                              | Provenance | Expected on success  |
| ---------------- | ------------------------------------------------------------------------------------ | ---------- | -------------------- |
| Install          | `HUSKY=0 npm ci`                                                                     | declared   | exit 0               |
| E2E (con build)  | `npx playwright test -c playwright.astro.config.ts test/e2e-astro/<spec>`            | declared   | verde                |
| E2E (reuso dist) | `PLAYWRIGHT_SKIP_BUILD=1 npx playwright test -c playwright.astro.config.ts <spec>`   | declared   | verde (dist vigente) |
| Admin foco       | `npx vitest run test/integration/observability.test.ts` (en `admin/content-manager`) | declared   | verde                |
| Mutation         | `npm run test:mutation`                                                              | declared   | reporte + baseline   |

## Scope

**In scope**:

- `test/e2e-astro/**` (migración de esperas + snapshot huérfano), `playwright.astro.config.ts` (solo reporters, si el Step 2 lo aprueba)
- `admin/content-manager/test/integration/observability.test.ts`
- `stryker.conf.mjs`, `AGENTS.md` (solo la línea de baseline de mutation)

**Out of scope**:

- Cubrir `storefront.js` en mutation (L de esfuerzo; queda diferido con trigger explícito).
- Cambiar `retries: 1` a 0 o paralelizar la suite (`fullyParallel`): la visibilidad de flakes se logra con reporter, no revirtiendo la configuración de CI que ya estabilizó la suite.
- Los sleeps acotados de publication tests (ver Current state).
- Reintroducir una verificación visual con `toHaveScreenshot`: si se quiere, es decisión nueva con sus propias fixtures; acá el huérfano se borra.

## Git workflow

- Branch: `advisor/309-test-signal-quality`.
- Commits por bloque: `test(admin): make observability test assert the log (plan 309)`, `test(e2e): replace networkidle with readiness waits (plan 309)`, `test(mutation): extend scope to printing quote and SW registration (plan 309)`.

## Steps

### Step 0: Baseline

`HUSKY=0 npm ci`. Corre el spec de observability y 2 specs E2E representativos (uno con `networkidle` masivo) verdes. Confirma los conteos citados con grep (si el número bajó porque otro trabajo migró specs, trabaja sobre el resto y anota el desvío).

### Step 1: El test de observability que asserta de verdad

En `observability.test.ts`, primer test:

- Quita `expect(true).toBe(true)` (`:45`).
- Opción preferida: tras el 404, asserta sobre `lines` capturadas que NO se logueó ninguna línea de error `unhandled` para ese request (el 404 no es un 500: su ausencia de log de error ES la aserción honesta), y renombra el test a lo que verifica ("responses carry x-request-id; 404s are not logged as unhandled errors" o el nombre que el código real justifique).
- El segundo test (500 real correlado) queda intacto: es la cobertura del título original.

Si, al leer el setup, resulta que el primer test puede provocar un 500 real de forma determinista (ruta que throw), prefiere ESA versión: asserta línea estructurada con el mismo `x-request-id`. Una sola de las dos, la que el código sostenga sin flakiness.

**Verify**: test verde; `grep -n "expect(true)" admin/content-manager/test/integration/observability.test.ts` → vacío. Opcional si sale gratis: un `grep` en el lint del admin para `expect(true)` — solo si el mecanismo de lint ya acepta reglas custom sin plugins nuevos; si no, fuera (ver Deferred).

### Step 2: `networkidle` → esperas por readiness, spec por spec

Patrón de reemplazo (establecido en el repo): `waitUntil: 'commit'` (o el default) + `waitForReady(page)` donde la app expone `__APP_READY__`, o auto-wait de locators/`expect.poll` sobre el estado que el test va a assertear. Orden: de menor a mayor tamaño (`storage-contract` y `cart-ux` al final). Por cada spec: migra, corre el spec SOLO, verde antes de seguir al siguiente. `PLAYWRIGHT_SKIP_BUILD=1` vale solo si el dist es del HEAD actual (recompila con `build:fast` si tocaste código del storefront; en este plan normalmente no).

Snapshot huérfano: verifica `grep -rn "toHaveScreenshot" test/e2e-astro` = 0 y borra el PNG de `mobile-home-ux.spec.ts-snapshots/` (y el directorio si queda vacío).

Visibilidad de flakes sin tocar retries: agrega el reporter JSON de Playwright SOLO en CI (patrón condicional del config: si `process.env.CI`, reporter `['json', { outputFile: ... }]` además del default) para que un test que pasa al reintento deje rastro inspeccionable. Si el config actual ya lo hace, no dupliques: anótalo y sigue.

**Verify**: `grep -rn "networkidle" test/e2e-astro` → 0; suite E2E completa verde en una corrida final; ningún spec queda con esperas fijas nuevas introducidas por la migración.

### Step 3: Mutation sobre el camino de dinero, con baseline nueva

1. Agrega a `mutate` en `stryker.conf.mjs` las rutas exactas de `printing-quote.js` y `sw-registration.js` (localízalas con grep; si un archivo no existe con ese nombre, usa el real y anota el desvío).
2. Corre `npm run test:mutation` UNA vez completa y anota tiempos: si supera ~20 min, STOP y repórtalo (decidir scope/tiempos es del dueño; no dejes corridas eternas como estado normal). Sigue siendo opt-in local: nada entra a CI en este plan.
3. Triagea survivors empezando por `order-submit.js`/`cart-view.js` (el golden de WhatsApp del plan 293 es el patrón: salida literal, no derivada): survivors que revelen aserciones débiles se endurecen con tests; survivors equivalentes se documentan. NO bajes el umbral ni excluyas archivos incómodos para "mejorar el número".
4. Actualiza la baseline en `AGENTS.md` (porcentaje global y por archivo) con la corrida real, y deja `storefront.js` explícitamente fuera con su trigger (ver Deferred).

**Verify**: reporte de Stryker pegado al PR (score por archivo antes/después); suite raíz verde con los tests de triage nuevos.

## Test plan

- Este plan ES tests: observability honesto (1), migración E2E sin red de seguridad nueva que no sea correr cada spec, triage de mutation con tests donde el survivor lo justifique.
- Cierre: suite raíz + admin foco + E2E completa verdes.

## Done criteria

- [x] `grep -rn "networkidle" test/e2e-astro` vacío; E2E completa verde; snapshot huérfano borrado
- [x] Sin `expect(true)` en observability; el test asserta sobre las líneas capturadas (o el 500 real)
- [x] Mutation con 5 archivos en scope, survivors de order/cart triageados, baseline de `AGENTS.md` actualizada con corrida real
- [x] Fila 309 en `plans/README.md`

## Resultado de ejecución (2026-12-26)

- **Step 0 / desvío de conteo**: el drift check mostró `networkidle` en
  **95** ocurrencias repartidas en 16 specs (no 86: planes posteriores
  agregaron `ver-al-mayor`, `ver-alcoholes`, `ver-artesanales-nav`, etc.);
  se migraron las 95. Snapshot huérfano confirmado (`toHaveScreenshot` = 0).
- **Observability** (`ce891790`): el primer test ahora se llama
  "responses carry x-request-id; 404s are not logged as unhandled errors",
  asserta que el 404 lleva `x-request-id` propio y que `lines` no contiene
  ninguna línea `unhandled error` ni menciona ese request id;
  `expect(true).toBe(true)` eliminado. El segundo test (500 real correlado)
  queda intacto.
- **E2E readiness** (`81d49e19`): las 95 esperas `waitUntil: 'networkidle'`
  pasaron a `waitUntil: 'domcontentloaded'` + `waitForReady`
  (`__APP_READY__`) ya existente o auto-wait de locator; en
  `storefront-visual-refinement` y `product-detail-content` se agregó el
  wait de readiness que faltaba. Snapshot
  `mobile-cart-offcanvas-390x844-…png` borrado. Reporter JSON condicional en
  CI (`test-results/e2e-report.json` además de `list`; sin tocar retries ni
  paralelismo): verificado con `CI=1` (expected 97, skipped 2, flaky 0). Cada
  uno de los 16 specs pasó solo antes de seguir; suite completa final 97
  passed / 2 skipped en ~22–24 s (antes >80 s por `networkidle`).
- **Mutation** (`e5d14be0`, ~90 s por corrida, muy por debajo del tope de
  20 min): desvío documentado — el plan nombraba `printing-quote.js` como
  "matemática de dinero", pero esa ruta es el controlador DOM (solo E2E);
  la matemática testeada por `printing-pricing.spec.js` vive en
  `astro-poc/src/lib/printing-pricing.js`, que es el módulo real agregado a
  Stryker junto con `sw-registration.js` (total 5 archivos con los 3
  existentes). Baseline nueva: **89.56% total / 91.77% covered** (892
  killed, 80 survived, 24 no cov), por archivo: `printing-pricing.js`
  98.79% (163/1/1), `cart-view.js` 97.00% (226/4/3), `order-submit.js`
  96.88% (186/4/2), `storefront-state.ts` 78.16% (272/58/18),
  `sw-registration.js` 77.59% (45/13/0). Triage de order/cart: se
  endurecieron tests de `order-submit` (contrato DOM del summary, subtotal
  con qty>1, limpieza de stale, errores ausentes, payload de
  `afterOrderRecorded`, `_blank`, restore falsy, inserción del error inline)
  y `cart-view` (`test/cart-view.dom-contract.spec.js`: contrato DOM completo,
  fallbacks de ids, empty/post-send, targeted update/removal, animateTotal,
  syncs); también mensajes/validaciones de printing y ancla `sw=on` de SW.
  Survivors restantes documentados como equivalentes/defensivos: cart-view
  (branch `changedItemId && .cart-item` y `shareRow.remove()` redundante
  antes de `replaceChildren`), order-submit (sentinel de `unavailableIds`
  no-array y guard `waWindow && typeof === object` con try/catch interno),
  printing-pricing (`value === undefined` redundante con el rechazo
  NaN/non-safe-integer) y sw-registration (early-return/catch/fallbacks
  vacíos que no cambian el predicado). `storefront-state.ts` conserva su
  baseline 78.16% (fuera del foco order/cart de este plan).
- **Verificación**: `npm test` → root 95 archivos/671 tests, admin 134/1078,
  MCP 10/94; `npm run typecheck` exit 0; `npm run lint` 0 errors; E2E
  completa 97 passed/2 skipped; `check-plan-archive` OK. `AGENTS.md`
  actualizado con baseline y exclusión de `storefront.js`.

## STOP conditions

- Migrar un spec introduce una carrera real (el test pasa solo a veces): vuelve ese spec a su espera original SOLO para ese archivo, commitea el resto, y repórtalo con la corrida inestable — no fuerces la migración en masa.
- La corrida de mutation supera el tiempo acotado del Step 3.2: STOP con el timing medido; el scope se recorta por decisión del dueño, no por timeout del executor.
- `__APP_READY__` no está disponible en alguna página que hoy usa `networkidle` (páginas sin la app viva): usa `expect.poll`/auto-wait de locator sobre el marcador real de esa página; si no hay marcador, STOP en ese spec y repórtalo.

## Maintenance notes

- Regla: ninguna espera E2E por red (`networkidle`); toda espera es por estado observable (ready flag, locator, poll).
- **Deferred:** mutar `storefront.js` (1.474 líneas, L) — reabrir cuando el plan de extracción posterior a 265 reduzca el archivo o cuando un refactor grande lo toque; mientras tanto su red es la caracterización existente.
- **Deferred:** prohibición mecánica de `expect(true)` en lint — solo si el admin adopta una regla custom sin plugins nuevos.
