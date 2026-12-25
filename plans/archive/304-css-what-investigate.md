# Plan 304: Investigar la cadena moderada astro→svgo→css-select→css-what — override probado o riesgo aceptado firmado

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice. **Este plan es de
> investigación: su entregable es una decisión con evidencia (override
> adoptado O fila de riesgo aceptado), no necesariamente un cambio de código.**

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- package.json astro-poc/package.json .github/workflows/security-audit.yml docs/operations/DEFERRALS.md`

## Status

- **Priority**: P3
- **Effort**: S (experimento) / M si el override limpia y hay que adoptarlo con evidencia completa
- **Risk**: MED si se adopta el override (fuerza un major en un parser transitivo); LOW si se cierra como riesgo aceptado
- **Depends on**: plan 303 (el registro de overrides aceptados y los conteos frescos de audit viven ahí; este plan consume su formato)
- **Category**: security
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)
- **Estado**: DONE — 2026-12-25 (`2e3a0db5`, Rama A)

## Why this matters

Es la primera vez que el audit de producción no da cero: 4 paquetes
moderados en una sola cadena build-time. No hay fix no-breaking upstream
(verificado en registry durante la auditoría: último svgo sigue
pinneando css-what ^7; último astro sigue pinneando svgo ^4.1), así que
las únicas salidas honestas son probar forzar css-what 8 con evidencia de
build limpio, o firmar un riesgo aceptado con condición de reapertura
clara. Lo que no vale: dejar el audit de producción en rojo permanente
sin dueño, o aplicar el `--force` que sugiere el audit (degrada astro a
5.x). Además, el `security-audit.yml` semanal gatea en `--audit-level=high`:
estos moderados nunca rompen CI, así que la señal solo existe si alguien
la mira — este plan la resuelve o la registra.

## Current state

- Cadena (verificada con `npm audit --omit=dev` en la auditoría): `css-what 7.0.0` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff; fixed en `>=8.1.0`) ← `css-select 6.0.0` ← `svgo 4.1.0` ← `astro 7.4.10` (`astro-poc/package.json:24`).
- Registry al auditar: `svgo` latest = 4.1.0 pinneando `css-what ^7.0.0`; `astro` latest 7.5.1 pinneando `svgo ^4.1.0`. El fix sugerido por `npm audit --force` degrada a astro 5.15.9: DESCARTADO explícitamente.
- Consumidores: cero imports directos de cualquier miembro de la cadena en `astro-poc/src`, scripts ni `tools/` (verificado por grep). SVGO corre dentro de la optimización de assets de Astro en build, sobre SVG/CSS del propio repo: input confiable, nada del parser llega al navegador.
- `package.json:180-184` ya tiene el bloque `overrides` de la casa (minimatch/re2js/katex, patrón `beae94d8`): un override nuevo de css-what sería el mismo mecanismo, con el mismo nivel de justificación escrita que exige el plan 303.
- `.github/workflows/security-audit.yml:31` audita con `--package-lock-only` y gate `--audit-level=high`.

## Commands you will need

| Purpose    | Command                                                                                                              | Provenance | Expected on success                            |
| ---------- | -------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------- |
| Install    | `HUSKY=0 npm ci`                                                                                                     | declared   | exit 0                                         |
| Audit prod | `npm audit --omit=dev --json`                                                                                        | declared   | JSON guardado (Step 0)                         |
| Registry   | `npm view svgo version dependencies.css-what; npm view astro version dependencies.svgo; npm view css-what@8 version` | declared   | versiones/patrones vigentes                    |
| Build full | `npm run build`                                                                                                      | declared   | exit 0 (preflight incluido; lento a propósito) |
| Guardrails | `npm run guardrails && npm run guardrails:assets`                                                                    | declared   | exit 0                                         |
| Contratos  | `npx vitest run` (suite raíz tras build)                                                                             | declared   | verde                                          |

## Scope

**In scope**:

- `package.json` (bloque `overrides`, solo si la Rama A gana) y `package-lock.json` (su subtree)
- `docs/operations/DEFERRALS.md` (fila nueva: riesgo aceptado en Rama B, o reapertura nueva si se adopta el override)
- Evidencia en el PR (salidas de audit, diff de dist resumido)

**Out of scope**:

- Upgradear astro/svgo de minor (los posee Dependabot; si un bump in-range trae el fix, el Step 0 lo detecta y este plan se cierra como resuelto-por-upstream).
- El `--force` de `npm audit` y cualquier downgrade de astro.
- Tocar el gate del workflow semanal (`--audit-level=high` queda; si la Rama A limpia producción, el audit prod vuelve a 0 y la señal se repara sola).

## Git workflow

- Branch: `advisor/304-css-what-investigate`.
- Rama A: `chore(deps): override css-what to fixed range with build evidence (plan 304)`. Rama B: `docs: accept css-what build-time moderate with reopen condition (plan 304)`.

## Steps

### Step 0: Re-medir antes de creer

1. `npm audit --omit=dev --json` completo: confirma que la cadena sigue siendo la única moderada prod y anota los GHSA exactos.
2. Registry (comandos de la tabla): si svgo ya adoptó css-what 8 o astro ya trae uno compatible, actualiza el lock (`npm install --package-lock-only`) y corre el audit: si producción vuelve a 0, el plan se cierra como resuelto-por-upstream con la evidencia pegada — no fuerces nada.
3. `grep -rn "css-what\|css-select\|svgo" astro-poc/src astro-poc/scripts tools scripts --include="*.ts" --include="*.js" --include="*.mjs"` → confirma cero imports directos (si aparece uno, anótalo: cambia el análisis de alcance).

### Step 1: Experimento del override (rama desechable)

En una rama/worktree temporal (NO en la rama del plan todavía):

1. `overrides: { "css-what": ">=8.1.0" }` en el `package.json` raíz (mismo bloque que minimatch/katex).
2. `npm install --package-lock-only`; confirma que css-what resuelve a 8.x y que el churn queda confinado a la cadena astro/svgo.
3. Build completo: `npm run build` (con preflight). Debe salir exit 0.
4. `npm run guardrails && npm run guardrails:assets` y suite raíz de contratos/build-contract en verde.
5. Diff de dist contra un build SIN override (el del Step 0: `git stash` el override o usa otro worktree): compara (a) lista de archivos, (b) tamaños por archivo de assets optimizados por SVGO. Un diff sano = mismas rutas, tamaños iguales o menores sin miles de bytes de diferencia inexplicada; un diff con rutas que cambian de forma o páginas que pierden SVG es fracaso del override. Pega el resumen del diff en el PR (comando: `diff -rq dist-sin dist-con` más el top de diferencias de tamaño con `du`).

### Step 2: Decisión con evidencia

- **Rama A (override limpio)**: trae el experimento a la rama del plan, commitea manifest+lock, y agrega a `DEFERRALS.md` la aceptación del override con su condición de reapertura (cuando svgo adopte css-what 8 nativamente o astro traiga svgo compatible, el override se retira). Verifica `npm audit --omit=dev` = 0 moderados.
- **Rama B (cualquier falla o diff sospechoso)**: descarta el experimento entero (nada de manifest/lock en la rama) y escribe en `DEFERRALS.md` la fila de riesgo aceptado: moderados build-time, input confiable del propio repo (evidencia: grep del Step 0.3), cero imports directos, gate semanal en high no afectado; reapertura = release de svgo con css-what 8 o astro con svgo ≥ fix. Fecha y disparador observables, formato de la fila del plan 303.

**Verify**: `npm audit --omit=dev --json` final pegado al PR (0 en Rama A; la cadena documentada en Rama B); build y guardrails verdes en la rama final.

## Test plan

- Sin tests nuevos: la evidencia es build completo + contratos existentes + diff de dist.
- Si algún contrato de build pinnea bytes exactos de assets SVGO, un verde tras el override es evidencia a favor; un rojo se investiga como posible Rama B, no se "actualiza el número" a ciegas.

## Done criteria

- [x] Rama A: override en manifest, lock confinado a la cadena, `npm audit --omit=dev` sin moderados de esta cadena, build+contratos verdes, diff de dist resumido en el PR (guardrails: ver nota de causa preexistente abajo)
- [x] Rama B: no aplica — se tomó Rama A
- [x] En cualquier rama: el `--force`/downgrade de astro NO se aplicó; fila 304 en `plans/README.md` con la rama tomada

## Resultado de ejecución (2026-12-25)

- Step 0: `npm audit --omit=dev` = 5 (3 moderate, 2 high): la cadena `astro@7.4.10 → svgo@4.1.0 → css-select@6.0.0 → css-what@7.0.0`
  sigue sin fix upstream (`svgo@4.1.0` fija `css-what ^7`; `astro@7.5.3` fija `svgo ^4.1.0`);
  además de los moderados de `css-what`, el audit actual marca **high** `domutils <=4.0.2`
  (GHSA-42h4-gpjh-8xhf, GHSA-67qx-9g9r-35qr) dentro de la misma cadena. Cero imports directos
  (`grep` sin resultados en `astro-poc/src`, `astro-poc/scripts`, `tools`, `scripts`).
- Step 1: el override sólo de `css-what >=8.1.0` baja los moderados de `css-what` pero deja
  4 high (`astro`, `svgo`, `css-select`, `domutils`) por el advisory nuevo. Se extendió el
  experimento a la cadena completa: `css-what >=8.1.0`, `css-select >=7.0.0`, `domutils >=4.1.2`.
  Lock resultante: 118 líneas, 9 entradas de la cadena (`css-what 8.1.0`, `css-select 7.0.0`,
  `domutils 4.1.2`, `domhandler 6.0.1`, `domelementtype 3.0.0`, `dom-serializer 3.2.0`,
  `entities 9.0.0` anidado, `boolbase 2.0.0`, `nth-check 3.0.1`), sin tocar el resto del grafo.
- Evidencia: `npm audit --omit=dev` final = **0**; `npm audit --json` final = 1 moderate dev
  (`postcss-selector-parser@7.1.6` vía `eslint-plugin-astro@3.2.1`, PR #564 abierta).
  `npm ci --ignore-scripts` con el lock parcheado exit 0; `npm run build` completo exit 0;
  `diff -rq` entre dist sin/con override vacío (1369 archivos en ambos, dist idéntico byte a
  byte); `npx vitest run` raíz 92 archivos / 636 tests verdes.
- Nota de causa preexistente: `npm run guardrails`/`guardrails:assets` en un worktree limpio
  fallan por assets huérfanos `assets/images/artesanales/*-v2.{webp,avif}` (el `product_data.json`
  commiteado en `4ecceabc` ya no los referencia; el worktree principal los menciona sólo en
  archivos generados/untracked). El fallo es idéntico sin el override y ajeno a este plan.
  El worktree principal tenía `data/product_data.json` modificado por el operador y no se tocó.
- Commit: `2e3a0db5` (`chore(deps): override css-what to fixed range with build evidence (plan 304)`).
  Deferred registrados en `DEFERRALS.md`: override aceptado con condición de reapertura y gate
  `security-audit.yml` a moderate diferido.

## STOP conditions

- El registry del Step 0 muestra un fix upstream in-range: ejecuta solo la rama "resuelto-por-upstream" y reporta (no fuerces el override).
- El diff de dist muestra cambios de contenido que no puedes explicar con los tamaños: es Rama B por definición — no commitees el override "totalmente limpio".
- El build completo tarda o falla por causas ajenas al experimento: separa la causa con el build sin override antes de concluir; si no se separa, STOP con ambas salidas.

## Maintenance notes

- Un override de parser transitivo es deuda con nombre y fecha: su reapertura (svgo con css-what 8) se revisa en el chequeo de audit semanal, no de memoria.
- **Deferred:** bajar el gate de `security-audit.yml` a moderate — no hacerlo mientras producción tenga moderados aceptados (Rama B): el workflow debe seguir distinguiendo señal accionable.
