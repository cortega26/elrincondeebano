# Plan 307: Reconciliar CATALOG_OPS (plan 295) con el MCP construido y parametrizar el origen (`by`) en el servicio de productos

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice. **El Step 1 es una
> puerta de decisión del dueño: sin su respuesta registrada, el resto del
> plan no se ejecuta.**

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- docs/architecture/CATALOG_OPS.md admin/content-manager/scripts/catalog-op.ts admin/content-manager/src/domain/products/productService.ts docs/operations/DEFERRALS.md plans/296-business-mcp-pricing-domain.md`

## Status

- **Priority**: P2
- **Effort**: S (decisión + `by`) / M–L si la decisión es construir el `workflow_dispatch` (eso sale de este plan como plan nuevo, ver Step 3)
- **Risk**: LOW para la rama de supersesión; MED si se construye superficie nueva con permisos de escritura (no se construye acá)
- **Depends on**: Fase 1 del plan 296 commiteada (el MCP existe en el repo; sin eso no hay nada que reconciliar)
- **Category**: direction
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

Coexisten dos diseños "canónicos" para operaciones headless de catálogo
sin que nadie haya declarado cuál manda: el spike del plan 295 recomienda
núcleo compartido + adaptador `workflow_dispatch` (rama + link de PR)
para agentes que llegan vía GitHub API sin shell; el plan 296 construyó
en cambio un MCP local stdio sobre la API del admin, sin mencionar al 295. Resultado: el prototipo `catalog-op` quedó huérfano sin cablear, la
fila de DEFERRALS sigue abierta, y TODAS las escrituras headless se
estampan `by: "admin"` porque el servicio hardcodea el origen — se
pierde exactamente la trazabilidad que motivó el spike. El próximo
agente que necesite operar catálogo tendrá que re-derivar cuál superficie
usar, que es el problema que el 295 quería matar.

## Current state

- `docs/architecture/CATALOG_OPS.md:36-39,143-145` — recomendación C empezando por B: núcleo `catalog-op` compartido + `workflow_dispatch` que empuja rama y deja link de PR; "no duplicar validaciones". Motivación (`:9-21`): agentes remotos vía GitHub API sin shell (180 ediciones `git` a mano, workflow write-permission one-off del PR #526 para UNA foto).
- `admin/content-manager/scripts/catalog-op.ts:1-4,12` — prototipo experimental, restringido a 4 campos, declarado "not wired to CI": sin script npm, sin workflow, sin tests de CI que lo ejerciten en el flujo real.
- `admin/content-manager/src/domain/products/productService.ts:175,264-266` — `ProductService` hardcodea `by: 'admin'` al estampar `field_last_modified`: imposible distinguir origen UI vs MCP vs CLI vs workflow. `CATALOG_OPS.md:140-142` ya lo nombraba como gap del spike.
- Ningún workflow de catálogo por `workflow_dispatch` existe en `.github/workflows/` (solo `images.yml` usa dispatch, para imágenes). `docs/operations/DEFERRALS.md:43` sigue OPEN a la espera de aprobación del plan de construcción.
- El MCP del plan 296 (`admin/business-mcp/src/adminClient.ts:130`) exige un admin loopback corriendo localmente y no lo auto-arranca: cubre agentes con shell, NO el caso remoto sin shell del spike. Sus writes entran por la API del admin y por tanto también se estampan `by: "admin"` sin distinción.

## Commands you will need

| Purpose         | Command                   | Provenance | Expected on success |
| --------------- | ------------------------- | ---------- | ------------------- |
| Admin tests     | `npm run admin:test`      | declared   | verde               |
| Admin typecheck | `npm run admin:typecheck` | declared   | exit 0              |
| Lint md         | `npm run lint:md`         | declared   | exit 0              |

## Scope

**In scope**:

- `docs/architecture/CATALOG_OPS.md` (addendum de reconciliación)
- `docs/operations/DEFERRALS.md` (resolver/ajustar la fila del `workflow_dispatch`)
- `admin/content-manager/src/domain/products/productService.ts` (parámetro de actor)
- `admin/content-manager/scripts/catalog-op.ts` (solo wiring de `by` si la rama de supersesión lo conserva; o borrado si la decisión es desecharlo — ver Step 2)
- Tests de productService que pinean `field_last_modified.by`

**Out of scope**:

- Construir el workflow `workflow_dispatch` de catálogo (si se decide construir, este plan produce el diseño y el plan nuevo numerado lo ejecuta; no se improvisa acá).
- Que el MCP envíe identidad por header HTTP (el lugar natural para estampar actor-MCP): se deja diseñado en el addendum y se construye solo si la decisión lo pide como parte del núcleo compartido.
- Ampliar `catalog-op.ts` más allá de los 4 campos del prototipo.

## Git workflow

- Branch: `advisor/307-catalog-ops-reconciliation`.
- Commits según rama: `docs: reconcile CATALOG_OPS with business MCP (plan 307)`, `feat(admin): parameterize mutation actor in ProductService (plan 307)`.

## Steps

### Step 0: Baseline

Plan 296 Fase 1 mergeado. Lee `CATALOG_OPS.md` ENTERO y el prototipo `catalog-op.ts` completo antes de proponer nada. Baseline: `admin:test` verde.

### Step 1: Puerta de decisión (STOP hasta tener respuesta del dueño)

Formula al dueño, con el resumen de una pantalla de CATALOG_OPS vs MCP, UNA pregunta cerrada:

> (a) ¿El MCP reemplaza al diseño 295-B? ¿Se cierra la superficie `workflow_dispatch` como superada por el MCP y se acepta por escrito el gap de agentes remotos sin shell? — o —
> (b) ¿Se construye 295-B (núcleo compartido + dispatch rama/PR) como complemento para agentes sin shell?

Registra la respuesta textual en el PR y en el addendum del Step 2. Sin respuesta ⇒ **STOP** (el resto del plan es ejecución de esa decisión, no otra). Si el dueño no está disponible en esta sesión, el entregable es solo este registro de la pregunta pendiente en `DEFERRALS.md` (actualizar el trigger a "decisión del dueño, formulada en PR <link>") y el plan queda BLOCKED con esa nota — eso TAMBIÉN es un cierre honesto.

### Step 2A: Rama supersesión (si la respuesta es (a))

1. Addendum en `CATALOG_OPS.md` (sección nueva al final, no reescribir la recomendación original): decisión, fecha, rationale (MCP local construido, costo de mantener dos superficies, gap remoto aceptado o mitigado por operación manual/PR), y cross-links al plan 296 y a esta reconciliación.
2. `DEFERRALS.md:43`: mover la fila a Resolved con la cita de la decisión (misma-commit rule del registro).
3. Prototipo `catalog-op.ts`: o se borra (si el núcleo compartido murió con B) o queda documentado como spike histórico en el addendum con su destino explícito. No dejar código zombie sin dueño: una de las dos, declarada.
4. Ejecuta el Step 3 (`by`) igual: la trazabilidad de origen sigue siendo necesaria entre UI y MCP aunque no haya dispatch.

### Step 2B: Rama construir-B (si la respuesta es (b))

1. El addendum declara al MCP como superficie local y a B como superficie remota, con el núcleo compartido como requisito (extraer la lógica de validación/aplicación que hoy vive duplicada entre `catalog-op.ts` y el server es trabajo del plan nuevo).
2. Escribe el plan nuevo numerado (siguiente libre tras el último de esta auditoría, siguiendo el formato de la casa) con: núcleo compartido extraído de `catalog-op.ts` + `ProductService`, workflow `workflow_dispatch` que solo crea rama + link de PR (sin merge, sin tocar `main`), permisos mínimos (`contents: write` solo en ese job, sin persistir credenciales más allá de lo necesario), y la advertencia conocida de CATALOG_OPS (`:107-109`): los PRs abiertos con `GITHUB_TOKEN` no disparan CI — diseño explícito de cómo se verifica ese PR (workflow con `pull_request` desde rama interna o check manual documentado).
3. Ejecuta el Step 3 (`by`) como primer paso de ese plan nuevo, no en este.

### Step 3: Parametrizar `by` en `ProductService` (rama A inmediata; rama B como paso 1 del plan nuevo)

- Agrega un parámetro de actor opcional a los métodos de mutación de `ProductService` que hoy hardcodean `'admin'` (`productService.ts:175,264-266`): default `'admin'` para no tocar callers existentes; `catalog-op.ts` (si sobrevive) pasa su actor (`'catalog-op'`).
- Tests: el suite existente de productService/contrato pasa a asertar el `by` recibido en un caso con actor explícito y el default `'admin'` en los demás (sin cambiar expectativas viejas a la fuerza: si un test pineaba `'admin'` en un camino que ahora debe seguir dando `'admin'`, queda igual).

**Verify**: `admin:test` + `admin:typecheck` verdes; `grep -n "by: 'admin'\|by: \"admin\"" admin/content-manager/src/domain/products/productService.ts` → solo en el default.

## Test plan

- Step 3: caso actor explícito vs default en el suite de productService.
- Docs: `lint:md`.

## Done criteria

- [x] Decisión del dueño registrada textual (PR + addendum) o plan BLOCKED con la pregunta formulada en DEFERRALS
- [x] `CATALOG_OPS.md` declara cuál superficie manda y por qué; prototipo con destino explícito (borrado o spike histórico)
- [x] Fila `workflow_dispatch` de DEFERRALS resuelta o ajustada con trigger observable en el mismo commit
- [x] `by` parametrizado con default `'admin'` (rama A) o como paso 1 del plan nuevo (rama B); tests verdes
- [x] Fila 307 en `plans/README.md` con la rama tomada

## Resultado de ejecución (2026-12-26)

- **Step 0**: `admin:test` baseline 134 archivos / 1078 tests verde; leídos
  `CATALOG_OPS.md` completo y `scripts/catalog-op.ts`; drift check sin
  cambios fuera de los planes 296/308 ya mergeados.
- **Step 1 — decisión del dueño registrada**: ante la pregunta cerrada (a)
  MCP reemplaza a 295-B vs (b) construir `workflow_dispatch` como complemento,
  el dueño respondió textualmente **"(a) MCP reemplaza a 295-B"**
  (2026-12-26). Se eligió la rama A.
- **Step 2A + Step 4** (`baa4f41e`): addendum §9 en
  `docs/architecture/CATALOG_OPS.md` (decisión, racional, gap de agentes
  remotos sin shell aceptado por escrito, cross-links a planes 295/296/307 y
  destino explícito del prototipo); `DEFERRALS.md` mueve la fila de
  `workflow_dispatch` a Resolved con landing ref y deja separada la fila de
  ingestión por URL (sigue OPEN por allowlist/SSRF, Deferred del plan 308).
  El prototipo huérfano `admin/content-manager/scripts/catalog-op.ts` y su test
  `catalogOpScript.test.ts` se retiraron en el commit de código.
- **Step 3** (`c28c12dc`): `ProductService.create` y `ProductService.edit`
  aceptan un parámetro `actor` opcional con default `'admin'` y lo estampan en
  `field_last_modified` (create: campo `name`; edit: cada campo mutado). Los
  callers existentes (rutas del admin, tests) no cambian; no queda ningún
  `by: 'admin'` hardcodeado en `productService.ts` (grep vacío; el default
  vive en la firma). Tests nuevos en `productService.test.ts`: create default
  `'admin'` + actor explícito `'catalog-op'`, y edit con actor explícito `'mcp'`
  en múltiples campos; los tests previos que pinean `'admin'` siguen igual.
  Estampar el actor del MCP vía header queda diferido y documentado en §9.
- **Verificación**: `admin:test` 133 archivos / 1076 tests (2 nuevos menos 4
  del test del prototipo retirado), `admin:typecheck`, `admin:lint` y
  `lint:md` en verde; `grep -n "by: 'admin'\|by: \"admin\""
  admin/content-manager/src/domain/products/productService.ts` vacío;
  `check-plan-archive` OK.

## STOP conditions

- Sin respuesta del dueño a la pregunta del Step 1: STOP con BLOCKED honesto (no elijas la rama "más probable").
- Parametrizar `by` exige tocar firmas públicas consumidas fuera del admin (p. ej. el MCP espera `by: "admin"`): repórtalo; el cambio de contrato va como decisión visible, no como refactor silencioso.

## Maintenance notes

- Una sola superficie headless canónica por clase de agente (con shell → MCP; sin shell → dispatch si se construye). Si aparece una tercera propuesta, primero se actualiza este addendum.
- Revisar en el PR: que el addendum no reescriba la recomendación histórica (es enmienda, como los ADR) y que el destino del prototipo sea inequívoco.
- **Deferred:** estampar actor desde el MCP vía header de la API admin — se diseña en el addendum; construirlo cuando el núcleo compartido (rama B) o una necesidad de auditoría por-origen lo pida.
