# Plan 310: Cerrar la decisión waitlist vencida — spot-check de SKUs AGOTADO, decisión del operador y código honesto en cualquier rama

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice. **El Step 1 y el
> Step 2 requieren respuesta del operador/dueño: sin ella, el entregable
> es la pregunta registrada, no una implementación elegida por ti.**

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- docs/operations/DEFERRALS.md astro-poc/src/lib/catalog.ts astro-poc/src/components/ProductDetail.astro astro-poc/src/scripts/storefront/dom-handlers.js test/e2e-astro/notify-when-back.spec.ts test/storefront.dom-handlers.spec.js`

## Status

- **Priority**: P2
- **Effort**: S (decisión + limpieza) / M si la decisión es re-habilitar
- **Risk**: LOW para decidir/limpiar; MED para re-habilitar (el operador ya juzgó una vez que las cards AGOTADO ensucian el catálogo)
- **Depends on**: none — pero el Step 1 es un spot-check de datos del dueño (5 SKUs), no trabajo de código
- **Category**: direction
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

La fila de diferidos venció en 2026-12 sin que nadie la re-confirmara —
exactamente el modo de fallo que el registro existe para evitar
("a stale register is worse than none"). Mientras tanto, 88 de 199
productos (`stock:false`) son invisibles en listados y mueren en un
aviso plano en la ficha, el handler de notify sigue shipped pero
inalcanzable, y dos specs E2E esperan su re-habilitación en `test.skip`.
La pregunta de fondo NO es de código: es si esos 88 SKUs son realmente
fuenteables (entonces esconderlos pierde ventas y señal de demanda) o
están muertos de verdad (entonces esconderlos es correcto y el wiring
inerte sobra). Este plan ejecuta ese spot-check y deja las tres ramas —
habilitar, re-diferir, retirar — con el código honesto en cada una.

## Current state

- `docs/operations/DEFERRALS.md:19` — "Waitlist re-enable (WhatsApp notify-when-back) | plan 210 (`D2=DEFERRED`) | Re-confirm the deferral decision (feature wired but inert; `test/e2e-astro/notify-when-back.spec.ts:10,60` still `test.skip`) | **2026-12** (calendar re-confirm) | OPEN — due 2026-12". Hoy es 2026-12-12: vencida sin decisión registrada.
- `astro-poc/src/lib/catalog.ts:358,395-399` — el filtro `stock !== false` excluye los AGOTADO de las cards: jamás se rinde un `[data-notify-whatsapp]`.
- `astro-poc/src/components/ProductDetail.astro:121-124` — la ficha de un AGOTADO muestra solo el aviso plano ("Vuelve a la categoría…"), sin alternativa de aviso.
- `astro-poc/src/scripts/storefront/dom-handlers.js:148-158` — el handler `notify_when_back` sigue presente y está cubierto por unit tests (`test/storefront.dom-handlers.spec.js:174-231`), pero inalcanzable desde cualquier elemento rendido.
- `test/e2e-astro/notify-when-back.spec.ts:9-10,60` — ambos specs `test.skip` con nota de re-habilitación. El diseño completo (render plan 166, spike plan 210 con umbrales de volumen de inbox en su Paso 2) vive en `plans/archive/` (busca las filas 166/210 en `plans/README.md`).
- Inventario al auditar: 88/199 productos con `stock:false` (re-cuenta al ejecutar).
- El operador escondió las cards AGOTADO deliberadamente (2026-08-29, según la nota del spec): cualquier re-habilitación contradice una decisión humana previa y necesita su re-confirmación explícita, no una inferencia del executor.

## Commands you will need

| Purpose    | Command                                                                                                                                   | Provenance | Expected on success  |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------- |
| Install    | `HUSKY=0 npm ci`                                                                                                                          | declared   | exit 0               |
| Suite foco | `npx vitest run test/storefront.dom-handlers.spec.js`                                                                                     | declared   | verde                |
| E2E foco   | `PLAYWRIGHT_SKIP_BUILD=1 npx playwright test -c playwright.astro.config.ts test/e2e-astro/notify-when-back.spec.ts` (solo Rama Habilitar) | declared   | verde (dist vigente) |
| Lint md    | `npm run lint:md`                                                                                                                         | declared   | exit 0               |

## Scope

**In scope** (según rama):

- Rama Habilitar: `astro-poc/src/lib/catalog.ts` (render de cards AGOTADO), `astro-poc/src/components/ProductDetail.astro` (alternativa de aviso), specs `test/e2e-astro/notify-when-back.spec.ts` (des-skip), textos de la rama notify existentes.
- Rama Retirar: `astro-poc/src/scripts/storefront/dom-handlers.js` (handler + su cableado), `test/storefront.dom-handlers.spec.js` (casos del handler), `test/e2e-astro/notify-when-back.spec.ts` (borrado).
- Todas las ramas: `docs/operations/DEFERRALS.md` (resolución/re-diferido en el mismo commit que el código).

**Out of scope**:

- Cualquier colector de analytics/tope de volumen nuevo (ADR 0010 lo prohíbe: el emisor actual es no-op medible; el umbral de inbox del plan 210 se evalúa con señal del operador, no instrumentando shoppers).
- Cambiar qué productos llevan `stock:false` en los datos (eso es operación de catálogo del dueño, no de este plan; el spot-check solo lee).
- Re-diseñar la ficha o el listado más allá de la rama notify.

## Git workflow

- Branch: `advisor/310-waitlist-decision`.
- Commits según rama: `feat(storefront): re-enable notify-when-back on out-of-stock (plan 310)` | `chore(storefront): remove inert notify-when-back wiring (plan 310)` | solo docs si es re-diferido: `docs: re-defer waitlist with new date (plan 310)`.

## Steps

### Step 0: Baseline y conteo fresco

`HUSKY=0 npm ci`; suite foco verde. Re-cuenta `stock:false` en `data/product_data.json` y lista 5 SKUs AGOTADOS al azar (semilla fija, anótala) para el spot-check.

### Step 1: Spot-check de inventario (dueño, 30 min)

Pregunta al dueño, con los 5 SKUs del Step 0 sobre la mesa: ¿cuáles de estos son fuenteables en la práctica (el proveedor puede traerlos, solo que hoy no hay) y cuáles están muertos (descontinuados/no se traen más)?

- Si la mayoría de la muestra está muerta ⇒ evidencia para Retirar o Re-diferir largo.
- Si son fuenteables ⇒ evidencia para Habilitar (la invisibilidad pierde ventas).
- Registra la respuesta SKU por SKU en el PR (nombres visibles para el dueño; sin datos sensibles).

Sin respuesta del dueño ⇒ **STOP**: el entregable parcial es esta lista de 5 SKUs + la pregunta en el PR, y el plan queda BLOCKED. No adivines la rama por el conteo 88/199.

### Step 2: Decisión registrada (dueño)

Con el spot-check, el dueño elige UNA rama y la grabas textual en el PR:

- **Habilitar**: re-habilitar notify-when-back.
- **Re-diferir**: mantener inerte con fecha nueva y condición observable (no otro "2026-12" sin dueño).
- **Retirar**: borrar el wiring muerto para siempre.

### Step 3A: Rama Habilitar

1. Restaura el render de cards AGOTADO según el diseño del plan 166 (léelo en `plans/archive/`): `catalog.ts` deja de filtrar `stock !== false` del render de cards, con el tratamiento visual de AGOTADO que el diseño ya especifica; la ficha (`ProductDetail.astro:121-124`) ofrece la alternativa de aviso con el mensaje pre-llenado de WhatsApp existente.
2. Des-skipea ambos specs de `notify-when-back.spec.ts`; el handler existente (`dom-handlers.js:148-158`) pasa a ser alcanzable sin cambios de contrato (verifica href, atributos a11y y el evento analytics-name ya definidos por el diseño; si el diseño 166 cambió, sigue el diseño, no tu invención).
3. Umbral de volumen del plan 210 Paso 2: no lo implementes como código; registra en DEFERRALS la condición de monitoreo del buzón (qué volumen de mensajes de aviso dispara re-evaluar) como tarea del operador.

**Verify**: `notify-when-back` E2E verde sin skips; suite raíz verde; inspección visual de listado y ficha con un AGOTADO real del catálogo.

### Step 3B: Rama Retirar

1. Borra el handler `notify_when_back` y su cableado en `dom-handlers.js`, los casos unitarios del handler en `test/storefront.dom-handlers.spec.js`, y el spec E2E completo.
2. `grep -rn "notify_when_back\|notify-when-back\|data-notify" astro-poc/src test` → vacío (fuera de este plan y de `plans/` históricos).

**Verify**: suites raíz/foco verdes; grep vacío; el registro de diferidos pasa la fila a Resolved con esta decisión.

### Step 3C: Rama Re-diferir

Sin cambios de código. Actualiza SOLO la fila de `DEFERRALS.md:19`: nueva fecha, dueño nominal de la re-confirmación y condición observable que la dispara (p. ej. "el spot-check muestra ≥X% de AGOTADO fuenteables" o una fecha calendario con responsable). Actualiza también la nota `test.skip` si menciona la fecha vieja.

**Verify**: `lint:md` exit 0; el diff toca solo `DEFERRALS.md` (+ nota del spec si aplicó).

### Step 4: Cierre del registro (todas las ramas)

`DEFERRALS.md` queda consistente con el código del mismo commit (regla same-commit del registro): Resolved con landing ref (habilitar/retirar) o fila re-diferida con fecha/dueño (re-diferir). `lint:md` verde.

## Test plan

- Rama Habilitar: los 2 specs des-skippeados + unit del handler ya existentes.
- Rama Retirar: suites verdes tras el borrado (la ausencia también se testea por grep en el PR).
- Rama Re-diferir: sin tests; lint md.

## Done criteria

- [x] Spot-check de 5 SKUs con respuesta del dueño registrada; rama elegida textual en el PR
- [x] Código consistente con la rama (E2E sin skips / wiring borrado con grep vacío / solo docs)
- [x] `DEFERRALS.md` actualizado en el mismo commit; ninguna fila "due" vencida sin decisión
- [x] Fila 310 en `plans/README.md` con la rama tomada

## Resultado de ejecución (2026-12-26)

- **Step 0**: baseline `npx vitest run test/storefront.dom-handlers.spec.js`
  verde (67 tests). Re-cuento en `data/product_data.json`: 206 productos,
  **88 con `stock:false`** (54 activos no archivados, 34 archivados). Muestra
  aleatoria de 5 **AGOTADOS activos** con semilla fija `310` (PRNG xorshift):
  `p-58e7888c7427` Marco Polo • Maní sin Sal (SnacksSalados); `p-f8d9b71c0cc5`
  McKay • Galletas de Coco (SnacksDulces); `p-7e3e83089448` Espumante Demisec
  • Misiones de Rengo (Espumantes); `p-7074cf17e641` Concha y Toro •
  Ensamblaje Devil's Collection (Vinos); `p-380be586b05d` Coca-Cola 2L
  (Bebidas).
- **Step 1 — spot-check del dueño**: los 5 SKUs fueron respondidos
  **"Fuenteable (puede volver)"** (5/5 fuenteables).
- **Step 2 — decisión del dueño**: pese al spot-check fuenteable, el dueño
  eligió textualmente la rama **Retirar** (no re-habilitar la waitlist).
- **Step 3B — rama Retirar** (`908995b7`): se eliminó el bloque del handler
  `[data-notify-whatsapp]` / `notify_when_back` en
  `astro-poc/src/scripts/storefront/dom-handlers.js`, sus dos casos unitarios
  y el caso de fall-through que dependía del nodo notify en
  `test/storefront.dom-handlers.spec.js` (ajustado a
  `[data-home-hero-cta]`), y se borró `test/e2e-astro/notify-when-back.spec.ts`.
  `grep -rn "notify_when_back\|notify-when-back\|data-notify" astro-poc/src test`
  vacío (la mención histórica del emisor en ADR 0010 queda como registro).
- **Step 4** (`908995b7` + cierre): fila "Waitlist re-enable" movida a
  Resolved en `DEFERRALS.md` con la decisión, el spot-check 5/5 y el landing
  ref; fila 310 en `plans/README.md`.
- **Verificación**: `storefront.dom-handlers.spec.js` 65 tests; root vitest
  95 archivos / 669 tests; E2E completa 97 passed (sin el spec retirado);
  `npm run build:fast`, `npm run typecheck`, `npm run lint` (0 errores),
  `npm run lint:md` y `check-plan-archive` verdes.

## STOP conditions

- El dueño no responde el spot-check o la decisión: BLOCKED con la evidencia parcial (lista de SKUs + pregunta), nunca una rama elegida por defecto.
- Re-habilitar exige tocar el filtro de stock para TODOS los listados de una forma que cambie el orden/clutter que motivó esconderlos (2026-08-29) más allá del diseño 166: repórtalo contra el diseño antes de improvisar variantes visuales.
- El diseño de los planes 166/210 no está en `plans/archive/` legible: STOP y repórtalo (sin diseño, "habilitar" es invento).

## Maintenance notes

- La lección operativa: toda fila con fecha calendario necesita dueño nominal o vence en silencio. El registro ya lo dice (`DEFERRALS.md:6-9`); este plan lo deja aplicado.
- **Deferred:** conteo de demanda por restock (cuántos shoppers piden aviso por SKU) — prohibido por ADR 0010 sin señal local del operador; si el buzón de WhatsApp se llena de pedidos de aviso, eso ES la señal manual para reabrir.
