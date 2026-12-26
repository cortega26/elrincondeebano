# Plan 305: Doc-gardening — el workspace MCP indexado, ADR corregidos por enmienda y `spec.md`/`todo.md` bannerizados como históricos

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- AGENTS.md README.md CLAUDE.md CONTRIBUTING.md docs/onboarding/BOOTSTRAP.md docs/onboarding/LOCAL_DEV.md docs/operations/VALIDATION_MATRIX.md docs/repo/STRUCTURE.md docs/architecture/CODEBASE_MAP.md docs/adr/0001-utilities.md docs/adr/0003-astro-migration.md docs/adr/0006-service-worker-caching-strategy.md spec.md todo.md docs/GEMINI.md docs/impeccable.md admin/business-mcp/README.md`

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW (prosa + enmiendas append-only; el riesgo es copiar conteos viejos)
- **Depends on**: Fase 1.5 del plan 296 commiteada (el workspace MCP existe y está verde; si no, indexarlo es ficción), plan 301 (la tabla de versiones del ADR 0006 debe reflejar la versión vigente tras su bump)
- **Category**: docs
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

`AGENTS.md` es el índice canónico que lee todo agente nuevo (vía
`CLAUDE.md`), y hoy describe un repo que ya no existe: dos suites de
test, dos workspaces, gates sin MCP, y ningún plan 296 en curso. El
costo es concreto: un agente rompe el MCP creyendo que solo corren dos
suites, o saltea el plan del dominio de precios. Suma deriva verificada
en tres ADR (uno manda a buscar un helper borrado, otro prescribe una
segunda instalación prohibida, el tercero nombra cachés que ya no
existen en pleno incidente), dos archivos raíz que se presentan como
plantillas vivas ejecutando comandos muertos, y dos protocolos de
agente cuyas verificaciones fallan contra el estado real.

## Current state

Verificado en la auditoría (conteos y rutas; re-deriva cada número desde
`package.json` y el árbol al ejecutar, no copies los de aquí):

- **Entry docs sin MCP**: `AGENTS.md:18-20` (estructura solo astro+admin), `:24-26` (planes 001–295+297, omite el 296 IN PROGRESS), `:35-37` (test = dos runners; lint/typecheck sin MCP), `:122` (checklist PR). `README.md:26-27`, `docs/onboarding/BOOTSTRAP.md:24-30`, `docs/repo/STRUCTURE.md:5-7` ("three/two packages"). `docs/onboarding/LOCAL_DEV.md:84` (`npm test` = dos suites). `docs/architecture/CODEBASE_MAP.md:90,105` + `docs/operations/VALIDATION_MATRIX.md:25-29` + `CONTRIBUTING.md:60-61` (gate raíz descrito solo storefront+admin; la fila `admin.yml` omite el job MCP). Gates reales: `package.json:44,67,73,98-102` y suites `mcp:*` `:27-33`. `CLAUDE.md:3-5` importa `AGENTS.md` (plan 288, correcto) y propaga la staleness.
- **ADR 0001** (`docs/adr/0001-utilities.md:13`): afirma `cfimg` implementado; cero hits de código quedan (retirado plan 292). El logger/`createCorrelationId` del mismo ADR siguen vivos.
- **ADR 0003** (`:27`): prescribe dos `npm ci` y bootstrap envolviendo ambos. Realidad: `package.json:34` bootstrap = un solo `npm ci` raíz; BOOTSTRAP prohíbe instalar en subpaquetes.
- **ADR 0006**: la tabla de versiones vivas (`:50-55`) dice `2026-10-18-sw-hardening` bajo su propio mandato "keep this table current" (`:47`); el SW real trae `2026-12-05-sw-refactor` en `service-worker.js:8-11` (o la del plan 301 si ya corrió). Y se contradice sobre la fuente editable: `:31-32` dice que los prefijos viven en `astro-poc/public/service-worker.js`; `:97-99` correctamente dice raíz=fuente, public=sync.
- **`spec.md`/`todo.md` raíz**: `spec.md:151,162-163` y `todo.md:57` citan `node --test test/cart.render.test.js ...` (inexistentes; Vitest reemplazó `node:test`, plan 024), `src/js/modules/cart.mjs` (árbol retirado) y `test/cart-ux/cart-ux.spec.ts` (la viva es `test/e2e-astro/cart-ux.spec.ts`). `spec.md:47-49` (scroll en `.offcanvas-body`) contradice a `todo.md:30-31` (`.offscreen-scroll-area`); el código vivo coincide con todo (`astro-poc/src/styles/global.css:1481-1488`). La única advertencia es `AGENTS.md:82-83` ("históricos… no se reutilizan"), invisible desde los propios archivos.
- **`docs/GEMINI.md:24`**: "Verified Commands" prescribe `node test/<name>.test.js` para tests individuales — comando muerto. El doc no está referenciado por ningún entry point (AGENTS/START_HERE/ACTIVE_SURFACES/README).
- **`docs/impeccable.md:13-16`**: el snippet de activación asserta `test -f .opencode/skills/impeccable/SKILL.md` (y equivalentes `.agents`/`.claude`/`.hermes`); en disco cada una es un archivo regular de 49 B con un puntero relativo a `vendor/impeccable/...`, no un directorio: los cuatro checks fallan de caja. El pin del submódulo (`89dd7ea1`) sí coincide con `:3`.
- **`admin/business-mcp/README.md:62-63,84,96,118,134`**: las tres configs de cliente (Codex, Claude Code, OpenCode) hardcodean `/home/carlos/.../dist/index.js`; el propio doc exige paths absolutos (`:36-38`), así que en cualquier otro clon el copy-paste nace roto (su troubleshooting `:210` hasta lo documenta).
- **Chequeado y limpio (no tocar)**: `CLAUDE.md:5` sí importa `@AGENTS.md`; cero links relativos rotos en `docs/` + entry points; todo `npm run X` citado en entry docs existe en el manifest raíz.

## Commands you will need

| Purpose      | Command                             | Provenance | Expected on success |
| ------------ | ----------------------------------- | ---------- | ------------------- |
| Lint md      | `npm run lint:md`                   | declared   | exit 0              |
| Links/planes | `node tools/check-plan-archive.mjs` | declared   | exit 0              |

## Scope

**In scope** (solo estos archivos):

- `AGENTS.md`, `README.md`, `CONTRIBUTING.md`, `docs/onboarding/BOOTSTRAP.md`, `docs/onboarding/LOCAL_DEV.md`, `docs/operations/VALIDATION_MATRIX.md`, `docs/repo/STRUCTURE.md`, `docs/architecture/CODEBASE_MAP.md`, `docs/repo/ACTIVE_SURFACES.json`, `docs/START_HERE.md` (solo el router de tareas si nombra superficies sin MCP)
- `docs/adr/0001-utilities.md`, `docs/adr/0003-astro-migration.md`, `docs/adr/0006-service-worker-caching-strategy.md` (enmiendas append-only AL FINAL de cada uno)
- `spec.md`, `todo.md` (solo banner superior, sin reescribir contenido)
- `docs/GEMINI.md`, `docs/impeccable.md`, `admin/business-mcp/README.md`

**Out of scope**:

- Reescribir el cuerpo histórico de los ADR 0001/0003/0006 (las decisiones quedan; se enmiendan).
- La reconciliación CATALOG_OPS↔MCP (plan 307) y las filas de DEFERRALS (planes 303/310): este plan no toca `DEFERRALS.md` ni `CATALOG_OPS.md`.
- Mover `spec.md`/`todo.md` a `plans/archive/` (el banner alcanza; moverlos es otra decisión con enlaces que auditar).

## Git workflow

- Branch: `advisor/305-docs-gardening`.
- Commits: `docs: index business-mcp workspace in entry docs (plan 305)`, `docs(adr): amend 0001/0003/0006 drift (plan 305)`, `docs: banner historical root spec/todo and fix agent protocol docs (plan 305)`.

## Steps

### Step 0: Baseline

`npm run lint:md` y `check-plan-archive` verdes. Re-deriva de `package.json` los conteos reales (workspaces, suites, scripts `mcp:*`): escríbelos en el PR y trabaja desde ahí. Confirma la Fase 1.5 del 296 y el 301 mergeados (dependencias); si el SW trae otra versión distinta a la citada, usa la vigente del archivo.

### Step 1: Indexar el workspace MCP en los entry docs

En cada archivo de la lista: agrega `admin/business-mcp/` como tercer workspace con su rol de una línea (cliente MCP local sobre la API del admin, stdio, ver su README), fila `mcp:validate`/`mcp:*` en comandos, "tres suites vitest" en `npm test`, plan 296 IN PROGRESS en la estructura de planes de `AGENTS.md`, y el job MCP en la fila `admin.yml` de `CODEBASE_MAP.md`. Linkea `admin/business-mcp/README.md` desde la tabla at-a-glance del `README.md`. Actualiza la fecha de `AGENTS.md`. Ningún conteo "3 paquetes/2 suites" puede sobrevivir en estos archivos: `grep -n "three packages\|two suites\|dos runners" <archivos>` → vacío al terminar.

**Verify**: `npm run lint:md` exit 0; grep de conteos viejos vacío.

### Step 2: Enmiendas a ADR 0001, 0003 y 0006

Agrega AL FINAL de cada ADR una sección `## Enmienda 2026-12 (plan 305)` con 2–4 líneas: qué afirmaba, qué es verdad hoy, qué plan lo cambió. Contenido mínimo:

- **0001**: `cfimg` retirado (plan 292: código, workflows, env y docs de API); el resto de utilidades sigue vigente.
- **0003**: instalación única `npm ci` en raíz (workspaces); prohibido instalar en subpaquetes (BOOTSTRAP).
- **0006**: tabla de versiones actualizada a la vigente en `service-worker.js` AL EJECUTAR (declara la versión y la fecha de lectura), y corrección: la fuente editable es la raíz `service-worker.js`; `astro-poc/public/` es copia sincronizada en build (como ya decía `:97-99`).

**Verify**: ningún cuerpo de decisión editado (el diff muestra solo agregados al final); lint md verde.

### Step 3: Banner en `spec.md` y `todo.md`

Agrega como primera línea útil de cada archivo (antes de cualquier título):

```
> **Histórico (2026-04, cart UX).** Superado: no ejecutar. Diseño vivo: `astro-poc/src/styles/global.css` (`.offscreen-scroll-area`); tests vivos: `test/e2e-astro/cart-ux.spec.ts`. Ver `AGENTS.md` §Método de trabajo.
```

Sin tocar el resto del contenido (es registro histórico; el banner basta).

**Verify**: `head -3 spec.md todo.md` muestra el banner; `git diff` de ambos archivos = solo el agregado.

### Step 4: Protocolos de agente y README del MCP

- `docs/GEMINI.md`: reemplaza el comando muerto por `npx vitest run <path>` y agrégalo a `docs/repo/ACTIVE_SURFACES.json` (y al router de START_HERE si lista protocolos de agente). Si al ejecutar descubres que ningún loader consume este doc, anota el hallazgo en el PR pero NO lo borres en este plan (borrar un protocolo vivo es decisión del dueño; ver STOP).
- `docs/impeccable.md`: corrige los checks a lo que existe — stub file presente como archivo regular + `test -f vendor/impeccable/.opencode/skills/impeccable/SKILL.md` — y una línea declarando qué formato consume cada loader si la sabes por el propio doc; si no la sabes, deja el check corregido y anota la duda en el PR en vez de inventar el contrato.
- `admin/business-mcp/README.md`: reemplaza las 5 rutas `/home/carlos/.../dist/index.js` por `<repo>/admin/business-mcp/dist/index.js`, conservando el aviso "path absoluto requerido" (`:36-38`) y ajustando el troubleshooting si menciona el path literal.

**Verify**: `grep -rn "/home/carlos" admin/business-mcp/README.md` → vacío; ejecutar el snippet corregido de `impeccable.md` en tu entorno → exit 0; lint md verde.

## Test plan

- Sin tests nuevos: `lint:md` + `check-plan-archive` + greps de conteos viejos y paths absolutos como verificación.
- Opcional pero recomendado: un script de una sola pasada que busque `node --test` y `/home/carlos` en los archivos tocados devuelva vacío.

## Done criteria

- [x] Ningún entry doc afirma 2 suites/2 workspaces sin MCP; `AGENTS.md` fecha actualizada y 296 visible
- [x] ADR 0001/0003/0006 con enmienda append-only fechada; tabla 0006 con la versión vigente leída del SW
- [x] `spec.md`/`todo.md` bannerizados, diff = solo agregado
- [x] `GEMINI.md` con comando Vitest, checks de `impeccable.md` verdes contra el disco, README del MCP sin paths de máquina
- [x] `npm run lint:md` + `check-plan-archive` exit 0; fila 305 en `plans/README.md`

## Resultado de ejecución (2026-12-26)

- **Entry docs** (`6a2ff965`): `AGENTS.md`, `README.md`, `CONTRIBUTING.md`,
  `BOOTSTRAP.md`, `LOCAL_DEV.md`, `VALIDATION_MATRIX.md`, `STRUCTURE.md`,
  `CODEBASE_MAP.md`, `ACTIVE_SURFACES.json` y `START_HERE.md` indexan
  `admin/business-mcp/` como tercer workspace, documentan los comandos
  `mcp:*`/`mcp:validate`, las tres suites Vitest, el job `unit-tests-mcp` en
  CI y `test-business-mcp` en `admin.yml`; `AGENTS.md` actualizado a
  2026-12-26 con los planes activos 296/305–311.
- **ADR** (`33b7b29a`, solo agregados al final): enmiendas 2026-12 en 0001
  (`cfimg` retirado en plan 292), 0003 (instalación única `npm ci` en monorepo
  de 3 workspaces) y 0006 (tabla de versiones vigente leída de
  `service-worker.js`: `2026-12-25-sw-precache-trim`; raíz editable,
  `astro-poc/public/` copia sincronizada).
- **Banner/protocolos** (`991f9ed7`): banner histórico en `spec.md` y `todo.md`
  (diff = solo agregado); `docs/GEMINI.md` usa `npx vitest run <path>` y quedó
  listado en `ACTIVE_SURFACES.json` (nota: ningún loader de este repo consume
  `GEMINI.md`; no se borra por decisión fuera de scope); `docs/impeccable.md`
  corrige los checks de stubs/symlinks (`test -f .opencode|.agents|.claude|.hermes/skills/impeccable`
  + `vendor/impeccable/.opencode/skills/impeccable/SKILL.md`) y aclara que el
  contrato de resolución de cada loader no está documentado en el repo (solo
  se verifica presencia y destino); `admin/business-mcp/README.md` reemplaza
  las 5 rutas `/home/carlos/...` por `<repo>/...`.
- **Verificación**: `npm run lint:md` exit 0 (79 files, 0 issues),
  `node tools/check-plan-archive.mjs` OK, `test/active-surfaces.contract.test.js`
  22/22, grep de conteos viejos/paths de máquina vacío, snippet corregido de
  `impeccable.md` exit 0 con submódulo inicializado.
- **Deferred** (registrado en `DEFERRALS.md`): mover `spec.md`/`todo.md` a
  `plans/archive/` requiere auditoría de enlaces; el banner es la mitigación.

## STOP conditions

- La Fase 1.5 del 296 o el 301 no están mergeados al ejecutar: indexar un workspace que no está en el árbol es ficción — detente.
- Descubres que `docs/GEMINI.md` SÍ lo consume un loader externo no versionado (evidencia en el repo): actualiza el comando pero no lo registres en ACTIVE_SURFACES sin decir en el PR por qué.
- Un conteo derivado de `package.json` contradice lo que este plan asume (p. ej. scripts `mcp:*` ya no existen): trabaja con el manifest real y anota el desvío; si el workspace desapareció, STOP.

## Maintenance notes

- Los conteos en prosa ("tres paquetes") son la fuente de esta deriva: al indexar, prefiere nombrar los workspaces/suites en vez de solo el número, para que el próximo alta se note en el diff.
- **Deferred:** mover `spec.md`/`todo.md` a `plans/archive/` — requiere auditar quién los linkea hoy (el banner de este plan es la mitigación suficiente por ahora).
