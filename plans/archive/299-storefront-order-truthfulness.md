# Plan 299: El pedido solo se registra cuando WhatsApp abre de verdad (+ fixture de parser para el JSON embebido en `<script>`)

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- astro-poc/src/scripts/storefront.js astro-poc/src/scripts/storefront/personalization.js astro-poc/src/lib/serialization.ts astro-poc/src/layouts/BaseLayout.astro astro-poc/src/components/StructuredData.astro test/serialization.spec.ts test/storefront.personalization.spec.js`

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW (la llamada debe seguir síncrona dentro del click handler para no perder el gesto del usuario)
- **Depends on**: none
- **Category**: bug
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)
- **Estado**: DONE — 2026-12-25 (`e37abbc7`, `bb109391`)

## Why this matters

Si el popup de WhatsApp se bloquea o el handoff falla, el storefront hoy
igual persiste el pedido como "último pedido", suma señales de
personalización como si se hubiera ordenado y muestra el toast de éxito:
"Repetir pedido" ofrece después un pedido que nunca salió. Es el camino
de ingresos del sitio mintiendo sobre su propio estado. La segunda mitad
cierra una duda de seguridad sin evidencia: el JSON del catálogo se
embebe en bloques `<script>` escapando solo `</`, y los tests fijan
formas "hostiles" solo por substring, sin parsear el HTML resultante.

## Current state

- `astro-poc/src/scripts/storefront.js:1074` — `executeSendOrder` llama `personalizationEngine.recordOrder(cart, profile, selectedPayment, substitutionPreference)` ANTES de abrir WhatsApp.
- `storefront.js:1088` — `globalThis.open('https://wa.me/${WHATSAPP_NUMBER}?text=${encodedMessage}', '_blank')`: el retorno se descarta (null si el popup fue bloqueado).
- Según la auditoría, `:1090` en adelante cierra el diálogo y muestra el toast de éxito sin distinguir el resultado. (Lee el bloque completo 1060–1100 en el Step 0; si el orden difiere, compáralo contra este extracto.)
- `astro-poc/src/scripts/storefront/personalization.js:110` — `recordOrder` persiste de inmediato `lastOrder`/órdenes recientes y sube `orderedCount` y señales asociadas.
- `astro-poc/src/lib/serialization.ts:1-3` — `safeScriptJSON` escapa solo secuencias `</`. Se embebe en `astro-poc/src/layouts/BaseLayout.astro:187`, `astro-poc/src/components/StructuredData.astro:200` y las experiencias JSON de index/combos, alimentado por strings del catálogo editables (operador/MCP) sin restricción de caracteres más allá de largo (`admin/content-manager/src/shared/schemas/product.ts:42-43` en los campos de texto).
- `test/serialization.spec.ts:39-53` — fija formas con comentarios HTML y escapes legacy como inertes, pero solo por aserción de substring: nunca parsea el HTML.
- La CSP del edge no tiene `'unsafe-inline'` en `script-src` (verificado plan 287): el impacto máximo hoy es corrupción de la página, no ejecución inline — por eso esto es fixture-primero, no fix a ciegas.

## Commands you will need

| Purpose         | Command                                                                             | Provenance | Expected on success |
| --------------- | ----------------------------------------------------------------------------------- | ---------- | ------------------- |
| Install         | `HUSKY=0 npm ci`                                                                    | declared   | exit 0              |
| Suite raíz foco | `npx vitest run test/serialization.spec.ts test/storefront.personalization.spec.js` | declared   | verde               |
| Suite raíz      | `npx vitest run`                                                                    | declared   | verde               |
| Typecheck astro | `npm run typecheck:astro`                                                           | declared   | exit 0              |

## Scope

**In scope**:

- `astro-poc/src/scripts/storefront.js` (solo `executeSendOrder` y su manejo de resultado)
- `astro-poc/src/lib/serialization.ts` (SOLO si el fixture del Step 2 reproduce desync)
- `test/serialization.spec.ts`, tests de personalización/order existentes en `test/` que cubran el envío

**Out of scope**:

- Cambiar el diseño del diálogo de checkout, el copy del toast de éxito, o las señales de personalización (`personalization.js` no se toca).
- Tocar la CSP (EDGE_SECURITY_HEADERS / plan 287) o los embeddings de BaseLayout/StructuredData salvo que el fixture demuestre que el problema está ahí y no en el escape.
- Unificar la fórmula de precio efectivo entre paquetes (plan 308).

## Git workflow

- Branch: `advisor/299-storefront-order-truthfulness`.
- Commits: `fix(storefront): record order only after WhatsApp handoff opens (plan 299)`, `test(storefront): parse-level fixture for safeScriptJSON (plan 299)` (+ `fix(storefront): escape < in safeScriptJSON (plan 299)` solo si el fixture lo justifica).

## Steps

### Step 0: Baseline y lectura del bloque

Lee `storefront.js:1060-1100` completo y los tests existentes que ejercitan `executeSendOrder`/`recordOrder` (grep en `test/`). Baseline: suites foco verdes. Confirma el orden citado; si `recordOrder` ya ocurre tras un chequeo de `open`, STOP y repórtalo (el hallazgo ya estaría cerrado).

### Step 1: Registrar solo con handoff confirmado

En `executeSendOrder`:

1. Captura el handle: `const waWindow = globalThis.open(url, '_blank', 'noopener');` — la llamada sigue SÍNCRONA dentro del handler del click (no la muevas tras un await: los blockers descartan opens sin gesto).
2. Si `waWindow` es null (bloqueado): NO llamar `recordOrder`, NO cerrar el diálogo, NO toast de éxito. Superficie de error inline en el diálogo siguiendo el patrón de errores ya usado en ese componente (lee cómo muestra errores de validación hoy; no inventes un sistema nuevo) y conserva `pendingOrderData` para reintentar.
3. Si abrió: recién ahí `recordOrder(...)`, cierre y toast como hoy.

Test (patrón: el harness existente de order/personalization en `test/`): stub de `globalThis.open` que devuelve null ⇒ `localStorage` sin `lastOrder` nuevo, `orderedCount` sin cambios, diálogo no cerrado; stub que devuelve objeto ⇒ conducta actual intacta.

**Verify**: test rojo antes / verde después; suites foco y raíz verdes; `typecheck:astro` exit 0.

### Step 2: Fixture de parser para `safeScriptJSON` (investigar antes de tocar)

Con `jsdom` (ya es devDependency raíz, v31 en el lock): construye el HTML mínimo que el layout emite (`<script type="application/json">` + salida de `safeScriptJSON(obj)` con las formas fijadas en `test/serialization.spec.ts:39-53` más variantes con `<!--`, `<script`, `-->` y combinaciones dentro de strings del catálogo). Parsea con `JSDOM`, extrae el contenido del bloque y verifica: (a) `JSON.parse` del contenido reconstruye el objeto original; (b) no aparecen elementos `<script>` extra fuera del bloque; (c) el resto del documento (un marcador posterior) sigue en el árbol.

- **Si el fixture pasa tal cual**: el resultado del plan es el fixture como test permanente en `test/serialization.spec.ts` (convierte las aserciones por substring en aserciones de parseo AQUÍ, sin cambiar `serialization.ts`). Cierra el hallazgo como investigado-no-reproducible y anótalo en el PR.
- **Si reproduce desync/corrupción**: escapa `<` como `\u003c` (y `>`/`&` solo si el fixture lo exige) en `safeScriptJSON` — es JSON-equivalente tras `JSON.parse` — y actualiza las expectativas fijadas en el spec. El fixture queda como regresión.

**Verify**: `npx vitest run test/serialization.spec.ts` verde en cualquiera de las dos ramas; el PR declara cuál rama se tomó y con qué salida del fixture.

## Test plan

- Nuevo: envío con popup bloqueado (sin persistencia ni cierre) y con popup abierto (conducta actual).
- Nuevo/convertido: fixture jsdom de parseo del JSON embebido (rama según Step 2).
- Patrón: harness existente de personalization/order-submit en `test/`; `test/serialization.spec.ts` para el fixture.

## Done criteria

- [x] Con `open` devolviendo null: sin `recordOrder`, sin cierre, error inline visible (test)
- [x] Con `open` exitoso: conducta idéntica a la actual (test del camino feliz existente sigue verde)
- [x] Fixture de parser permanente; rama tomada (fix o investigado) declarada con evidencia en el PR
- [x] Suites raíz + `typecheck:astro` verdes; fila 299 en `plans/README.md`

## Resultado de ejecución (2026-12-25)

- Step 1 (`e37abbc7`): `executeOrderSendFlow` en `order-submit.js` abre WhatsApp de forma
  síncrona antes de cualquier efecto; si el handle es nulo muestra error inline
  (`#order-confirm-error`, `role="alert"`) y no registra pedido, no persiste señales, no cierra
  el diálogo ni muestra toast. `dom-handlers.js` restaura el pending order cuando el handoff
  falla, por lo que el botón «Enviar por WhatsApp» se puede reintentar. `Navbar.astro` agrega el
  elemento de error dentro del diálogo con el mismo patrón que `#payment-error`.
  - Desvío deliberado del snippet del plan: no se pasa la feature `noopener` a
    `window.open(url, '_blank', 'noopener')` porque por especificación devuelve `null` incluso
    cuando la ventana abre, lo que haría fallar todos los handoffs reales; se abre con
    `('_blank')` y se corta `waWindow.opener = null` inmediatamente después.
  - Tests: `order-submit.spec.js` (popup bloqueado ⇒ sin `recordOrder`/localStorage/cierre/toast
    y error inline; popup abierto ⇒ pedido persistido, cierre, toast y `opener` cortado; pending
    restore reintentable), `storefront.dom-handlers.spec.js` (restaura pending ante fallo), y
    stubs E2E de éxito actualizados para devolver un handle en lugar de `null`.
- Step 2 (`bb109391`): fixture JSDOM de parseo en `test/serialization.spec.ts` con strings
  hostiles (`</script>`, mayúsculas, `<!--`, `-->`, `<script`, combinaciones y escapes legacy)
  embebidos en `<script type="application/json">` y `application/ld+json`; verifica
  `JSON.parse` idéntico al objeto original, un único `<script>` y marcadores antes/después.
  El fixture **pasa tal cual con el escaper actual**: rama «investigado-no-reproducible en
  JSDOM», no se modifica `serialization.ts`; las aserciones por substring existentes se
  convirtieron a aserciones de parseo.
- Verificación: suites foco (`serialization`, `storefront.personalization`, `order-submit`,
  `storefront.dom-handlers`, `storefront-record-order.guardrail`) 5 archivos / 107 tests verdes;
  `typecheck:astro` 0 errores; `typecheck:e2e` verde; `lint:astro` 0 errores (53 warnings).
  `npx vitest run` raíz: 92/93 archivos verdes (638 tests); el único fallo es
  `test/category-registry.contract.test.js` por el cambio sin commitear del dueño en
  `data/category_registry.json` (descripción de Rones), ajeno a este plan.
- **Deferred (registrado en DEFERRALS):** endurecer el schema de textos del catálogo
  (caracteres permitidos en nombre/descripción); con el fixture de parseo no hace falta.

## STOP conditions

- Abrir WhatsApp requiere gesto síncrono y tu refactor introduce un `await` antes del `open` que rompa el camino feliz (lo verás en el test del camino feliz): vuelve al orden síncrono, no insistas con la versión asíncrona.
- El fixture de parser no corre con jsdom disponible (API distinta): usa el parser HTML que ya esté en `node_modules` vía dependencias existentes; si no hay ninguno, STOP y repórtalo — no agregues dependencias en este plan.

## Maintenance notes

- Regla: ningún efecto persistente (pedido, señales, toast de éxito) antes de confirmar el handoff externo que lo justifica.
- Revisar en el PR: que el mensaje de error por popup bloqueado se vea en mobile (donde el bloqueo es más común) y no rompa el flujo de reintento.
- **Deferred:** endurecer el schema de textos del catálogo (caracteres permitidos en nombre/descripción) — el fixture de este plan decide si hace falta; con escape correcto, el texto libre es seguro por construcción.
