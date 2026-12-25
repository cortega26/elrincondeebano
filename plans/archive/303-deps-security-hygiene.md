# Plan 303: Higiene de dependencias y seguridad CI — pin de wrangler al día, registro DEFERRALS veraz, credenciales de checkout y `anymatch` muerto

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- package.json package-lock.json astro-poc/package.json .github/workflows/static.yml docs/operations/DEFERRALS.md docs/operations/DEPENDENCY_POLICY.md test/vendor.anymatch.test.js`

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW (el bump de wrangler toca solo el deploy del worker de headers, verificable con dry-run)
- **Depends on**: none (si el plan 298/Fase 1.5 del 296 regeneró el lockfile, este plan hereda ese lock y solo suma el subtree de wrangler)
- **Category**: security
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)
- **Estado**: DONE — 2026-12-25 (`153a7fb8`, `90bfd461`, `54996ac3`, `a57899c3`)

## Why this matters

El registro que los operadores consultan miente en las dos direcciones:
afirma 4 highs dev que ya no existen (levantaron con bumps mergeados en
noviembre) y omite los moderados de producción que sí existen; además
dice "overrides rechazados" de un `minimatch` que el manifest SÍ fuerza
hace un mes, sin dueño para ese riesgo. Mientras tanto los únicos highs
reales del árbol (cadena dev wrangler→miniflare→ws) no pueden levantarse
por rango porque wrangler está pinneado exacto y viejo, el workflow de
deploy es el único que no desactiva la persistencia de credenciales de
checkout, y hay una dependencia directa muerta (`anymatch`) cuyo único
consumidor es un test de un fork vendoreado que ya no existe.

## Current state

- **Wrangler**: `package.json:131` `"wrangler": "4.158.0"` exacto (deliberado, plan 280 — en `beae94d8`). `npm audit` ejecutado en la auditoría: 3 high = `ws >=8 <8.23` (GHSA-37g9-w4hg-h9qr) vía `miniflare` vía wrangler 4.158.0; el fix del audit instala `wrangler@4.173.1` ("outside the stated dependency range") y el registry confirma que el miniflare del último wrangler pinnea `ws 8.23.1` (arreglado). El pin ya se movió una vez por Dependabot (4.156→4.158, `26479be6`): es bumpeable, solo que exige merge consciente. Uso: solo deploy del worker de headers edge (`package.json:83-84`, `infra/cloudflare/edge-security-headers/`).
- **Registro stale**: `docs/operations/DEFERRALS.md:23` dice "23 dev: 4 high, 16 moderate, 3 low; production 0" levantables "merging PR #539 (lighthouse 13.6.0…)" y "No downgrades or overrides". Realidad verificada contra el lock: `lighthouse 13.6.0`, `puppeteer-core 25.16.0`, `markdown-it 15.0.3`, `markdownlint-cli2 0.24.0`, `zod 4.6.7` únicos; los bumps aterrizaron por PR #543 (`26479be6`, 2026-11-12), no hay merge de #539 en el log. Audit actual: 7 paquetes (3 high dev wrangler/ws, 4 moderate prod — cadena css-what, plan 304). Y `:25` mantiene el override de `minimatch` como "rejected" mientras `package.json:180-184` ya fuerza `minimatch>=11.0.8`, `re2js>=2.8.7`, `katex>=0.18.2` (aterrizó `beae94d8`, 2026-12-05; lock: minimatch 11.0.10 bajo padres que declaran ^10, katex 0.19.1 bajo `^0.16.0`).
- **Checkout**: `.github/workflows/static.yml:44-47` y `:74-77` omiten `persist-credentials: false`; el job de deploy tiene `pages: write` + `id-token: write` (`:67-70`) y el workflow declara `permissions: contents: read` a nivel workflow (`:19-20`), lo que acota el token pero no lo apaga durante build/canary. Es el único workflow con checkout sin la línea (29 ocurrencias de `persist-credentials: false` en el repo; estándar en `ci.yml:28,56,75`).
- **`anymatch`**: `astro-poc/package.json:23` `"anymatch": "3.1.3"` exacto, cero imports en `astro-poc/src`, `astro-poc/scripts` o `tools/` (verificado por grep). Único consumidor: `test/vendor.anymatch.test.js:8-31`, cuyo fork vendoreado (`astro-poc/vendor/anymatch/`) ya no existe (retirado en plan 203, `40b67f86`). El lock ya trae `anymatch 3.1.3` transitivo vía `unstorage` (dep de astro). Upstream sin releases desde 2024-09-18.
- **TS split** (solo nota de política): `docs/operations/DEPENDENCY_POLICY.md:99-107` registra root/astro `^6.0.3` vs admin `^7.0.2` (plan 113, por peers de typescript-eslint/@astrojs-check). El workspace MCP (plan 296) es un segundo consumidor TS7. NO converger: los peers siguen bloqueando (`typescript-eslint` <6.1, `@astrojs/check` `^5||^6`, verificado en registry). Solo se actualiza el texto.

## Commands you will need

| Purpose           | Command                                                                                       | Provenance                  | Expected on success                      |
| ----------------- | --------------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------- |
| Install           | `HUSKY=0 npm ci`                                                                              | declared                    | exit 0                                   |
| Audit prod        | `npm audit --omit=dev --json`                                                                 | **executed** (auditoría 14) | conteo registrado en el PR               |
| Audit full        | `npm audit --json`                                                                            | **executed**                | idem                                     |
| Registry wrangler | `npm view wrangler version`                                                                   | declared                    | versión 4.173.x o la vigente al ejecutar |
| Dry-run deploy    | `npx wrangler deploy --dry-run --config infra/cloudflare/edge-security-headers/wrangler.toml` | declared                    | exit 0                                   |
| Tests raíz foco   | `npx vitest run` (tras quitar el test de anymatch)                                            | declared                    | verde                                    |

## Scope

**In scope**:

- `package.json` (pin wrangler), `package-lock.json` (subtree wrangler/miniflare/workerd)
- `astro-poc/package.json` (quitar anymatch), `test/vendor.anymatch.test.js` (borrar)
- `.github/workflows/static.yml` (dos líneas)
- `docs/operations/DEFERRALS.md` (filas dev-audit y override de minimatch), `docs/operations/DEPENDENCY_POLICY.md` (párrafo TS)

**Out of scope**:

- La cadena css-what de producción (plan 304, investigate-only con otra salida).
- Quitar o endurecer los overrides ya adoptados (quedan como workaround aceptado con condición de reapertura nueva; ver Maintenance).
- Bumps masivos in-range (los posee Dependabot; este plan solo mueve el pin exacto y lo que el lock arrastra).
- Tocar el workflow `security-audit.yml` (su gate `--audit-level=high` queda como está; con el pin nuevo los highs dev desaparecen y la señal vuelve a ser útil).

## Git workflow

- Branch: `advisor/303-deps-security-hygiene`.
- Commits: `chore(deps): bump wrangler pin past ws advisory (plan 303)`, `chore(workflows): do not persist checkout credentials in static.yml (plan 303)`, `chore(deps): drop dead anymatch direct dep (plan 303)`, `docs: reconcile DEFERRALS dev-audit row and overrides (plan 303)`.

## Steps

### Step 0: Baseline con evidencia fresca

Corre y guarda las salidas (van al PR): `npm audit --json`, `npm audit --omit=dev --json`, `gh pr view 539 --json state,mergedAt` y `git log --oneline --grep=539 --grep=lighthouse -i | head`. Confirma contra el log real (no contra este plan) qué PR aterrizó los bumps de lighthouse/markdownlint y úsalo como landing ref en el Step 3. Baseline: `HUSKY=0 npm ci` + suite raíz verdes.

### Step 1: Bump del pin de wrangler

1. `npm view wrangler version` → fija el pin exacto a esa versión (mantén el pin exacto: es decisión del plan 280 que este plan no revierte, solo refresca).
2. Regenera el lock (`npm install --package-lock-only` en raíz; revisa que el churn quede confinado al subtree wrangler/miniflare/workerd y que NO aparezcan copias duplicadas nuevas de paquetes fuera de él).
3. Dry-run del deploy del worker de headers (comando de la tabla). Si el dry-run no es viable sin credenciales en tu entorno, ejecútalo igual y registra el error exacto: un fallo de auth es aceptable como evidencia, un fallo de config/worker NO — ese es STOP.

**Verify**: `npm audit --json` ya no lista la cadena ws/miniflare como high; dry-run sin errores de validación de config.

### Step 2: `persist-credentials: false` en `static.yml`

Agrega la línea a ambos `actions/checkout` (`:44-47`, `:74-77`), espejando el formato exacto de `ci.yml`. El job solo necesita `git rev-parse HEAD` del checkout, que funciona sin credenciales persistidas.

**Verify**: `grep -c "persist-credentials: false" .github/workflows/static.yml` → 2; `grep -rn "persist-credentials" .github/workflows/` sin workflows con checkout que lo omitan (documéntalo con el comando; si aparece otro, agrégalo al commit y anótalo).

### Step 3: Registro veraz (DEFERRALS + política TS)

- Reescribe la fila dev-audit (`DEFERRALS.md:23`) desde las salidas del Step 0 (post-bump): conteos reales dev/prod, cadenas vigentes (css-what prod → plan 304; residuos aceptados minimatch/katex SOLO si siguen tras el Step 1), y mueve lo ya resuelto (highs de lighthouse/markdownlint) a la sección Resolved con su landing ref REAL del Step 0. Elimina el mecanismo "merge #539" si ya no aplica.
- Fila del override (`:25`): pasa a aceptado con fecha y commit (`beae94d8`), condición de reapertura = que `@eslint/config-array`/`typescript-estree` adopten minimatch 11 nativos y `micromark-extension-math` publique línea compatible con katex 0.19. **No quites los overrides del manifest** (el lock ya corre con majors forzados: minimatch 11.0.10, katex 0.19.1; quitarlos reintroduce los advisories).
- `DEPENDENCY_POLICY.md:99-107`: una frase — `admin/business-mcp` se suma a `admin/content-manager` como consumidor TS7; el trigger de reevaluación (peers typescript-eslint/@astrojs-check) no cambia. NO intentes converger versiones de TS en este plan.

**Verify**: `npm run lint:md` (o el check de markdown de la casa que uses en el repo) exit 0; ningún conteo en el texto que no salga de tus JSON del Step 0/1.

### Step 4: Fuera `anymatch` directo y su test

1. `grep -rn "anymatch" astro-poc/src astro-poc/scripts tools admin --include="*.ts" --include="*.js" --include="*.mjs" | grep -v node_modules` → debe dar vacío (salvo el propio manifest/test). Si aparece un import real, STOP: no es dependencia muerta.
2. Quita la línea de `astro-poc/package.json:23`, regenera lock (`npm install --package-lock-only`), borra `test/vendor.anymatch.test.js`.
3. Confirma que el lock sigue resolviendo `anymatch` transitivo vía `unstorage` (un solo cambio de dueño en el grafo, ninguna versión nueva).

**Verify**: suite raíz verde sin el test borrado; `npm run build:fast` exit 0; `npm ls anymatch` en astro-poc lo muestra solo transitivo.

## Test plan

- Borrado: `test/vendor.anymatch.test.js` (su razón de ser murió con el fork, plan 203).
- Existentes como red: suite raíz completa, build rápido, dry-run de wrangler, audit antes/después pegado al PR.

## Done criteria

- [x] `npm audit --json` sin highs de la cadena wrangler/ws; conteos antes/después en el PR
- [x] `static.yml` con `persist-credentials: false` ×2; ningún workflow con checkout lo omite
- [x] `DEFERRALS.md` sin el mecanismo #539 ni "production 0" falsos; overrides aceptados con reapertura; política TS nombra al MCP sin converger
- [x] `anymatch` fuera del manifest directo; raíz + build verdes; fila 303 en `plans/README.md`

## Resultado de ejecución (2026-12-25)

- Step 0: PR #539 está **CLOSED** sin mergear; el landing real de los bumps de lighthouse/markdownlint
  es PR #543 (`26479be6`, 2026-11-13). Baseline `npm ci` + suite raíz 93 archivos / 640 tests verdes.
- Step 1 (`153a7fb8`): wrangler exacto `4.158.0 → 4.177.0`; lock con churn limitado a
  wrangler/miniflare/workerd y sus deps hoisteadeas (ws 8.23.1; sin copia anidada de miniflare/ws);
  `npm audit --json` antes 9 (4 moderate, 5 high) → después 6 (4 moderate, 2 high);
  `npm audit --omit=dev` antes/después 5 (3 moderate, 2 high). Los 2 highs restantes son
  `css-select`/`domutils` de la cadena de producción `astro→svgo→css-what` (plan 304).
  Dry-run del worker de headers OK (`Total Upload 6.09 KiB`, sin bindings).
- Step 2 (`90bfd461`): `persist-credentials: false` en los dos `actions/checkout` de
  `static.yml`; barrido de todos los workflows: 0 checkouts sin la línea.
- Step 4 (`54996ac3`): `anymatch` fuera de `astro-poc/package.json` (1 línea de lock; sigue
  transitivo vía `astro→unstorage`) y borrado `test/vendor.anymatch.test.js`; suite raíz 92
  archivos / 636 tests verdes; `build:fast` OK.
- Step 3 (`a57899c3`): fila dev-audit reescrita con evidencia 2026-12-25; fila de overrides
  aceptada (`beae94d8`, 2026-12-05) con condición de reapertura; highs de lighthouse/markdownlint
  movidos a Resolved con `26479be6`/PR #543; `DEPENDENCY_POLICY.md` suma `admin/business-mcp`
  como consumidor TS7. `npm run lint:md`: 0 issues.
- Restricción de alcance: la cadena de producción `astro→svgo→css-select→{css-what,domutils}`
  queda para el **plan 304**; `postcss-selector-parser@7.1.6` (dev, eslint-plugin-astro) queda
  cubierto por la PR abierta de Dependabot #564.

## STOP conditions

- El dry-run de wrangler falla por validación de config del worker (no por auth): repórtalo; no merges el pin nuevo.
- `gh`/git log del Step 0 contradice la landing ref de este plan: usa la REAL y anota el desvío — el entregable es un registro veraz, no defender este texto.
- Aparece un import real de `anymatch` en el Step 4: STOP (ya no es limpieza, es cirugía de deps).

## Maintenance notes

- El pin exacto de wrangler se refresca cuando el audit semanal marque highs en su cadena; ese chequeo es el disparador, no un ciclo fijo.
- Revisar en el PR: el diff del lock fuera del subtree de wrangler (debe ser cero o explicable) y que ningún override se haya tocado.
- **Deferred:** la cadena moderada de producción astro→svgo→css-select→css-what — plan 304 (investigate-only; hoy sin fix upstream no-breaking).
