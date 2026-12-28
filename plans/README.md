# Implementation Plans

Índice de los planes de implementación (001–311). Generados por `/improve deep`
en catorce auditorías (2026-06-14 → 2026-12-12) y ampliados por la directiva de
migración del 2026-07-15 (plan 055) y el master roadmap del Content Manager
TS (plan 127). El retiro de Python (plan 069) se ejecutó el 2026-08-11 de
forma revertible. El histórico completo vive en
[`archive/README-history.md`](archive/README-history.md).

| Auditoría | Fecha      | Commit     | Planes  |
| --------- | ---------- | ---------- | ------- |
| 1         | 2026-06-14 | `4751633`  | 001–012 |
| 2         | 2026-07-14 | `633eeb8`  | 013–024 |
| 3         | 2026-07-14 | `877f179`  | 025–038 |
| 4         | 2026-07-15 | `8c903e3`  | 039–054 |
| 5         | 2026-07-15 | `30dbab7`  | 055     |
| 6         | 2026-07-16 | `30dbab7`  | 056–069 |
| 7         | 2026-08-03 | `30dbab7`  | 070–085 |
| 8         | 2026-08-11 | `cefdd9f`  | 086–097 |
| 9         | 2026-08-12 | `ccb921f`  | 098–126 |
| 10        | 2026-08-17 | `ee20b0f6` | 128–169 |
| 11        | 2026-09-14 | `0847089c` | 170–214 |
| 12        | 2026-10-18 | `97b21096` | 218–251 |
| 13        | 2026-11-12 | `6d0a29af` | 280–295 |
| 14        | 2026-12-12 | `a347be6d` | 298–311 |

**Status values**: `TODO | IN PROGRESS | PARTIAL | DONE | BLOCKED (reason) |
REJECTED (rationale)`, más `SUPERSEDED`/`ABSORBED` (reemplazados por el plan
055), `UNBLOCKED` (dependencia resuelta) y `RECONCILED` (plan consolidado como
hoja de ruta).

**Regla de archivo (fija e inevitable, 2026-08-12)**: al marcar un plan
`DONE`, su archivo se mueve a `plans/archive/` EN EL MISMO CAMBIO (git mv);
los DONE recientes se conservan como registro en las tablas de este README.
Los planes `SUPERSEDED`/`ABSORBED` también viven en `archive/` (precedente
050–054, 040–049 y 055); en la raíz solo queda la cola activa (`README.md`).
Está enforced mecánicamente por
`node tools/check-plan-archive.mjs` (falla si un plan DONE está fuera de
`archive/` o un link no resuelve): corre en `npm run validate`, en
lint-staged (`plans/**/*.md`) y en CI (`ci.yml`).

Cada executor debe leer el plan completo antes de empezar, respetar sus STOP
conditions, y actualizar su fila al terminar.

## Estado actual — 2026-08-13

- **Plan 127 (master roadmap del Content Manager)**: DONE el 2026-08-13 —
  las 3 fases (F1.1–F3.6, 50 ítems) verificadas, archivado en
  `plans/archive/127-content-manager-improvement/`; gates finales
  (`validate` + `validate:release`) verdes (`ee20b0f6`).
- **Auditoría 9 (098–126)**: completa el 2026-08-12 — todos DONE y
  archivados (bugs 098–105, tests 106–109, retiros de superficie 110–111,
  batch 2 112–126).
- **Auditoría 8 (086–097)**: completa el 2026-08-12 — 086–097 DONE y
  archivados; gates finales verdes. Ítems diferidos cerrados el 2026-08-12
  (`ff277fe`): search/filtro/expand de categorías, OG lifecycle automático
  (096) y media relocation (097).
- **Auditoría 7 (070–085)**: completa el 2026-08-11 (todos DONE, archivados).
- **Auditoría 6 (056–069)**: completa el 2026-08-11 (todos DONE, archivados).
  Retiro reversible de Python ejecutado (tag `v1.x-python-final` en
  `cefdd9f`; rollback: `git revert` o `git checkout v1.x-python-final --
admin/product_manager/`).
- **Residuales de Auditoría 3 (030, 031, 038)**: DONE el 2026-08-12 y
  archivados — la cola de planes TODO está vacía. 040–047 y 049 (Auditoría
  4, Python) quedaron `SUPERSEDED` al retirar Python (capacidades migradas
  al Content Manager TS).
- Los planes archivados se conservan como registro en las tablas de este
  README (regla de archivo enforceada por `tools/check-plan-archive.mjs`).

---

## Auditoría 13 — 2026-11-12 (`/improve deep`, commit `6d0a29af`)

Auditoría completa (9 categorías, 9 subagentes paralelos, "very thorough")
sobre `origin/main` `6d0a29af`. El checkout local estaba en `bd2aae28`, 14
commits atrás. Esa diferencia no tenía código fuente: solo catálogo,
manifiestos, lockfile, 2 pins de actions y 2 líneas de AGENTS. Cada hallazgo
de la tabla lo **vetó el advisor contra la fuente**, en vivo o con la API de
`gh`. Los duplicados entre subagentes se consolidaron: SEC-01=DX-01,
TD-01=DIR-01=DX-02=COR-A-01, TEST-03=DIR-03=DOCS-04, TEST-04=TD-08 y
SEC-06=DEP-01. Todos los comandos de los planes están marcados `declared`,
salvo las lecturas que el advisor ejecutó. Decisión del dueño (2026-11-12):
las copias derivadas del catálogo se **generan, no se versionan** (plan 284).
Alcance pedido: todos los hallazgos con beneficio neto positivo.

**Regla DEFERRALS**: el advisor solo escribe en `plans/`. Por eso cada
executor registra en [`DEFERRALS`](../docs/operations/DEFERRALS.md) los
`**Deferred:**` de su plan **en el mismo commit en que lo cierra**.

**Estado (cierre 2026-11-12)**: los 16 planes (280–295) están DONE y
archivados; `npm run validate` pasa. Acciones que quedan solo en el dueño:
fusionar la PR #539 de Dependabot, aplicar el ruleset del 281, confirmar HSTS
con `curl -sI` tras el deploy del Worker (287) y abrir el PR de imágenes que
deja `images.yml`. Diferidos vivos en
[`DEFERRALS`](../docs/operations/DEFERRALS.md).

| Plan                                                 | Título                                                                   | Prioridad | Esfuerzo  | Depende de        | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------ | --------- | --------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [280](archive/280-ci-security-hygiene.md)            | Higiene de seguridad de CI (audit semanal, tokens, wrangler, Dependabot) | P1        | M         | —                 | DONE — 2026-11-12 (`91052594`, rama `advisor/280-ci-security-hygiene`, fast-forward a `main`; audit semanal sin la pierna muerta, `images.yml` en modo PR sin token persistido, job de auto-commit con credenciales borrado, wrangler 4.156.0 fijado, permisos por job, rollback del canary en el grupo `pages`, Dependabot con labels/ecosistemas reales; workflow tests 10/10, raíz 553/553, lint 0, lint:md 0)                                                                                                                                                                                                                                                                 |
| [281](archive/281-main-branch-ruleset.md)            | Ruleset de `main` con CI requerido + auto-merge por autor del PR         | P1        | S + dueño | 280               | DONE (pendiente aplicar ruleset) — 2026-11-12 (`b42a7b03`, rama `advisor/281-main-branch-ruleset`, fast-forward a `main`; auto-merge gateado por el autor del PR y sin checkout, ruleset versionado que exige `CI Verification Summary`, tests workflow 6/6, raíz 556/556, lint 0; el dueño debe aplicar el ruleset tras el merge)                                                                                                                                                                                                                                                                                                                                                |
| [282](archive/282-cart-price-index.md)               | Índice de precios en cada página: checkout nunca con precios viejos      | P1        | M         | —                 | DONE — 2026-11-12 (`da57de36`, rama `advisor/282-cart-price-index`, fast-forward a `main`; `cart-price-index` en cada página con delta gz home +2112 B ≤ 3072, `getCartPriceIndex` + `applyCartPriceIndex` puro, `loadCart`/checkout sanean la proyección (una sola verdad render/total/mensaje), aviso de link compartido parcial y marca de líneas sin stock; unit focus 79/79, raíz 569 (9 skip build-contract), E2E 86p/2s, typecheck/lint/build verdes; desvío revisado por advisor: el test de no-colapso se reemplaza por el contrato de `sanitizeCart` — reabrir si aparece un par vivo con mismo name/category/image e ids distintos)                                    |
| [283](archive/283-repeat-order-discount.md)          | Repetir pedido conserva descuentos; cantidades enteras                   | P1        | S         | 282               | DONE — 2026-11-12 (`d848b422`, rama `advisor/283-repeat-order-discount`, fast-forward a `main`; `recordOrder` persiste `discount`, ida y vuelta real rojo→verde (`recordOrder → loadLastOrder → hydrateCartFromOrder`), repetir renderiza la proyección viva sin persistirla y `clampQty`/`parseSharedCartPayload` truncan fracciones; raíz 573/573, typecheck/lint/build verdes, E2E cart+storage 30/30)                                                                                                                                                                                                                                                                         |
| [284](archive/284-generated-catalog-copies.md)       | Copias del catálogo generadas, no versionadas (PR de un archivo)         | P1        | M         | 280               | DONE — 2026-11-12 (`d798163a`, rama `advisor/284-generated-catalog-copies`, fast-forward a `main`; las 3 copias Astro son generadas/ignoradas, `--json-only` + `data:sync:json`, `globalSetup` de vitest, typecheck/dev con sync previo; clon fresco lint/typecheck/vitest/admin/build/tree verdes y E2E 86p/2s sin copias; PR simulada de un archivo con tree check 0; ADR 0009 enmendado)                                                                                                                                                                                                                                                                                       |
| [285](archive/285-catalog-tests-rules-not-values.md) | Tests de catálogo por reglas, no valores; regla de descripciones         | P2        | S         | 284               | DONE — 2026-11-12 (`aa57ac57`, rama `advisor/285-catalog-tests-rules`, fast-forward a `main`; la regla de descripciones es un test (rojo con `p-7a7d9d85683f`, verde tras corregir Nestlé), e2e de ficha guiado por catálogo (sonda +10 de precio verde) y sin pins de valores; raíz 574/574, build/tree-check/typecheck/lint verdes, E2E 86p/2s)                                                                                                                                                                                                                                                                                                                                 |
| [286](archive/286-build-markup-lcp-jsonld.md)        | Una imagen prioritaria por página + JSON-LD fiel al precio visible       | P2        | S         | —                 | DONE — 2026-11-12 (`3944f736`, rama `advisor/286-build-markup`, fast-forward a `main`; home y ficha emiten 1 `fetchpriority="high"` (conteo de coincidencias), JSON-LD con precio efectivo, imagen absoluta codificada y label de categoría; contrato de build registrado en guard+CI con sonda 19→fallo; raíz 577, SEO 20, typecheck/lint/E2E 86p/2s verdes; LH home 73 desktop / 72 móvil vs baseline 75/74, dentro del gate −2 — un rerun móvil dio 69 y se atribuye a ruido; desvío por premisa: el plan asumía un solo grid `ProductCard` en la home y hay dos, así que la prioridad explícita se extendió a `ProductCard`/`ProductGrid`/`HomeProductSection`/`index.astro`) |
| [287](archive/287-edge-hsts.md)                      | HSTS en el edge (ADR 0004) validado por el inspector                     | P2        | S         | 280               | DONE (pendiente verificación live del dueño) — 2026-11-12 (`1c908019`, rama `advisor/287-edge-hsts`, fast-forward a `main`; HSTS `max-age=31536000` en la política del Worker (sin `includeSubDomains`/`preload`), inspector lo valida solo si está presente, tests foco 32/32 y raíz 578/578, lint/lint:md 0; el dueño debe confirmar con `curl -sI` tras el deploy del Worker)                                                                                                                                                                                                                                                                                                  |
| [288](archive/288-catalog-docs-and-agent-context.md) | Runbook de catálogo, RUNBOOK veraz, CLAUDE.md importa AGENTS.md          | P2        | S         | 281, 284, 285     | DONE — 2026-11-12 (`bdd870e0`, rama `advisor/288-catalog-docs`, fast-forward a `main`; `CATALOG_CHANGES` documenta el flujo de un archivo, metadata `by:"git"`, campos requeridos, fotos y validaciones; RUNBOOK sin `initApp`/`#product-data`; START_HERE y AGENTS apuntan al runbook; CLAUDE.md importa `@AGENTS.md`; lint:md 0, contratos de superficies 24/24, raíz 578/578)                                                                                                                                                                                                                                                                                                  |
| [289](archive/289-root-coverage-in-ci.md)            | Umbrales de cobertura raíz aplicados en CI                               | P2        | S         | —                 | DONE — 2026-11-12 (`34242af2`, rama `advisor/289-root-coverage-ci`, fast-forward a `main`; el job `unit-tests-root` corre `--coverage`, medición 71.07/63.99/75.83/71.73 (muy por encima de 33/25/28/33, sin ajustar umbrales) y ratchet de `sw-registration` verde; test de workflow y matriz de validación actualizados; raíz 579/579, lint:md 0)                                                                                                                                                                                                                                                                                                                               |
| [290](archive/290-admin-integrity-fixes.md)          | Admin: sin fantasmas tras 422, OG de categoría Node, idempotencia        | P3        | S–M       | —                 | DONE — 2026-11-12 (`f500c52a`, rama `advisor/290-admin-integrity`, fast-forward a `main`; PUT de storefront y comandos de registro validan sobre clones, OG con el tool Node, idempotencia solo cachea `ok` e ids por intento con UUID, change-set rechaza id duplicado y usa `max(order)+1`; admin 885/885, typecheck/lint verdes; los tests de 422/registro/OG/idempotencia/change-set se demostraron rojo→verde; desvío: la reasignación catálogo+registro sigue sin ser atómica (deferral))                                                                                                                                                                                   |
| [291](archive/291-admin-publication-robustness.md)   | Admin: pull/commit-sin-push/timers/cancel honestos + push pendiente      | P3        | M         | 284 (recomendado) | DONE — 2026-11-12 (`7e2b5d5c`, rama `advisor/291-admin-publication-robustness`, fast-forward a `main`; pull fallido = job `failed` con hint de `rebase --abort`, commit sin push = `committed_not_pushed`, recuperación de arranque encola en vez de bloquear el registro, timers >24.8 días re-armados, cancelar un job `running` devuelve 409 y se añadió `/git/push-pending` + UI de `ahead`; admin 893/893, typecheck/lint 0, E2E admin 30/30; sonda rojo→verde del pull demostrada)                                                                                                                                                                                          |
| [292](archive/292-dead-surface-cleanup.md)           | Retirar tools pre-Astro, flag CFIMG y huérfanos versionados              | P3        | S         | 280, 284          | DONE — 2026-11-12 (`66475d60`, rama `advisor/292-dead-surface-cleanup`, fast-forward a `main`; 10 tools pre-Astro fuera + `LEGACY_ROOT_PATHS` actualizado, CFIMG retirado de action/workflows/env/docs, huérfanos públicos y cola Python fuera y `.gitignore` cubre la cola TS; además se borró el webp huérfano de Atún Líder 160g que solo referenciaba `sync_queue.json`; raíz 576/576, guardrails/build/tree-check/E2E 86p/2s/lint/lint:md verdes; sonda del guard 10/10)                                                                                                                                                                                                     |
| [293](archive/293-test-quality-pass.md)              | Tests que pueden fallar + control positivo de guardrails + golden WA     | P3        | S–M       | 282, 291          | DONE — 2026-11-12 (`cbc4dc37`, rama `advisor/293-test-quality`, fast-forward a `main`; aserciones exactas en job runner/publicación/OG, secret scan con control positivo por patrón (11) y base-ref honesto en push a `main`, golden literal del mensaje de WhatsApp; admin 893/893, raíz 583/583, repetición 10/10, guardrails/secret-scan/lint/lint:md/typecheck verdes)                                                                                                                                                                                                                                                                                                        |
| [294](archive/294-sw-navigation-cache.md)            | SW: caché HTML por ruta y fallback offline honesto                       | P3        | S         | 282               | DONE — 2026-11-12 (`2bc35828`, rama `advisor/294-sw-navigation-cache`, fast-forward a `main`; navegación cacheada por path (una entrada para `?q=`/`utm_*`), fallback `/pages/offline.html` primero con compat a `/index.html`, prefijos bump a `2026-11-12-sw-nav-key` y copia pública byte-idéntica; SW 12/12, raíz 586/586, guardrails/build/tree-check/E2E 86p/2s/lint verdes; sonda 3/3 roja)                                                                                                                                                                                                                                                                                |
| [295](archive/295-spike-headless-catalog-ops.md)     | Spike: entrada headless de operaciones de catálogo (dirección)           | P3        | M         | 284, 288          | DONE — 2026-11-12 (`b4c0cdbc`, rama `advisor/295-spike-catalog-ops`, fast-forward a `main`; diseño en `docs/architecture/CATALOG_OPS.md` (7 secciones + resultado) y prototipo dry-run `catalog-op.ts` con test 4/4; **recomendación: núcleo compartido + `workflow_dispatch` que empuja rama y deja el enlace de PR (C empezando por B)**; admin 897/897, typecheck/lint/lint:md verdes)                                                                                                                                                                                                                                                                                         |

### Orden de ejecución recomendado (Auditoría 13)

280 → 281 (acción del dueño: aplicar el ruleset) → 282 → 283 → 284 → 285 →
286 → 287 → 288 → 289 → 290 → 291 → 292 → 293 → 294 → 295.

### Dependencias (Auditoría 13)

- **280 antes de 281.** `images.yml` empuja hoy directo a `main` y el
  ruleset lo bloquearía. El 280 lo pasa a modo PR.
- **280 antes de 284 y 292.** Los tres tocan `product-data-guard.yml`,
  `.gitignore` y workflows. El 280 borra el job de auto-commit, que hacía
  `git add` de las copias.
- **280 antes de 287.** El deploy del Worker debe usar `wrangler` fijado.
- **282 → 283 → 294 en serie.** Tocan los mismos archivos del storefront;
  el fallback del SW alimentaba el repricing del carrito.
- **284 antes de 285, 288, 291 y 295.** Tras el 284, una PR de catálogo
  edita un solo archivo y la publicación del admin vuelve a pasar CI.
- **291 antes de 293.** El 291 reescribe los tests de cancelación que el
  293 endurece.

### Acciones que solo puede hacer el dueño (Auditoría 13)

- Antes de ejecutar nada: `git pull --ff-only` (el `main` local estaba 14 commits atrás de `6d0a29af`).
- **281**: aplicar el ruleset (`gh api -X POST repos/cortega26/elrincondeebano/rulesets --input .github/rulesets/main-protection.json`) una vez fusionado el 280.
- **287**: confirmar o cambiar los valores de HSTS (`max-age=31536000`, sin `includeSubDomains`, sin `preload`) y verificarlo con `curl -sI` tras el deploy del Worker.
- **280**: abrir el PR de imágenes desde el enlace que deja `images.yml` (el repo no permite que `GITHUB_TOKEN` cree PRs, y así debe seguir).
- Fusionar la PR #539 de Dependabot (15 minors, CI verde).
- Investigar en la UI de Dependabot por qué no hay PRs de patch desde el 2026-10-21 (DEP-06).
- Decidir si la personalización ("Tus frecuentes") y las sugerencias de acompañamiento siguen o se retiran (COR-S-07).

---

## Mejoras de producto 2026-12 — Content Manager

| Plan                                              | Título                                          | Prioridad | Esfuerzo | Depende de    | Estado                                                                                                                           |
| ------------------------------------------------- | ----------------------------------------------- | --------- | -------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| [297](archive/297-content-manager-ux-overhaul.md) | Overhaul UX y design system del Content Manager | P1        | L        | 093, 127, 271 | DONE — 2026-12-05: dirección Cuaderno de Despacho, filtro tri-estado de stock, upload AVIF con polling y Finish Reviewer `ship`. |

## Iniciativa 2026-12-03 — MCP de negocio y precios

Trabajo nuevo, fuera de las auditorías 1–13: un MCP local (Codex / Claude Code
/ OpenCode) como cliente del Content Manager, más un dominio privado de
costos, competencia y promos en `data/.pricing/` (gitignored). El repo y el
sitio son públicos: los costos nunca entran en `product_data.json`.

| Plan                                            | Título                                                                      | Prioridad | Esfuerzo | Depende de              | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------- | --------- | -------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [296](296-business-mcp-pricing-domain.md)       | MCP de negocio local + dominio privado de precios y promos                  | P1        | L        | 095, 217, 284, 288, 291 | PARTIAL — sin trabajo activo: Fases 1, 1.5, 2 y **3a** verdes: F1/F1.5 (`59b03733`, `17ee5e78`; MCP base/catálogo/git, lock/CI/guards); **Fase 2** (`d2bf3296`, `22bbe65a`): dominio privado en `data/.pricing/` (gitignored, 0600, markup 20%+$500), 15 rutas `/api/v1/pricing/*` + OpenAPI/ROUTE_POLICY, UI `/pricing` (Auditoría/Mapeo/Ajustes, read-only, CSV), 7 tools MCP `pricing_*`, oferta saga/outbox, guardrail de privacidad; **Fase 3a** (`6375dbc3` split, `d7cf2b6d`, `079fe78e`): gate de publish en preview/POST/programadas (fail-closed si pricing ilegible, sin costos en errores), `riesgo_fin_promo` contra oferta aplicada, 3 tools MCP de ofertas con `confirm` (28 tools), tests admin 140/1138 + MCP 12/116, lint/typecheck/lint:md/guardrails/check:plans verdes. Fase 3b (scraper/snapshots/sync) BLOCKED por Líder (`307 /blocked` Akamai/Queue-it + captcha PerimeterX en Chromium; fallback manual/CSV primario); **Fase 4a** (`0a429400` split, `8bf1181d`): dashboard por categoría (`by_category` + `Sin cobertura`), recordatorios derivados de ofertas 72 h y notificaciones UI sin estado (admin 140/1143, MCP 12/116; E2E precios 2/2; lint/typecheck/lint:md/guardrails/check:plans verdes); Fase 4b (superficie extendida/programación activa) DEFERRED con trigger de pedido concreto; triggers de 3b/4b en `DEFERRALS.md`. |
| [319](archive/319-pricing-surface-hardening.md) | Endurecimiento acotado de la superficie de precios privados (auditoría 296) | P1        | S        | 296 F2–4a               | DONE — 2026-12-28 (`a36973c8`; guard de fórmulas CSV, permisos 0700/0600 dir/archivo/backups, guardrail sobre copias generadas; foco pricing 50/50, lint/typecheck/lint:md/check:plans/guardrails verdes).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**Fases**: 1) MCP base + catálogo + git; 2) precios + UI + captura manual; 3) scraper Líder + promos + ofertas; 4) pulido (CSV, imágenes, bundles). Cada
fase es revertible con `git revert`; la Fase 1 es puramente aditiva.

---

## Auditoría 14 — 2026-12-12 (`/improve deep`, commit `a347be6d` + árbol sucio)

Auditoría completa (9 categorías, 9 subagentes paralelos, "very thorough")
sobre el checkout en `a347be6d` **con el árbol sucio del dueño** (WIP sin
commitear del plan 296: `admin/business-mcp/`, scripts `mcp:*`, job en
`admin.yml`). 73 hallazgos brutos; el advisor los vetó en vivo contra la
fuente y una segunda opinión adversarial (`advisor`) corrigió tres cosas
antes de numerar: (1) los defectos del artefacto sin commitear **no se
numeran** — se pliegan a la **Fase 1.5** agregada al plan 296 (lockfile,
guardas de rama protegida/purge, correctness del cliente, cobertura/CI
del workspace), porque no se puede abrir un defecto contra código que no
existe en ningún commit y el gate de la Fase 1 no puede estar verde sin
lockfile; (2) el undo de purge de `DELETE /products/:id` es inalcanzable
(nunca persiste el change-set) — se resuelve dentro del 298 según
alcanzabilidad medida; (3) la copia pública del SW ya fue rechazada en la
Auditoría 10 y `/`+`/index.html` no se "deduplican" (fallback offline,
plan 294). Alcance pedido por el dueño: todos los hallazgos con beneficio
neto positivo. Comandos marcados `declared` salvo los ejecutados en la
auditoría (`npm audit`, conteos, greps) según cada plan.

**Regla DEFERRALS**: el advisor solo escribe en `plans/`. Cada executor
registra los `**Deferred:**` de su plan en
[`DEFERRALS`](../docs/operations/DEFERRALS.md) en el mismo commit de cierre.

| Plan                                                      | Título                                                                                                       | Prioridad | Esfuerzo | Depende de    | Estado                                                                                         |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------- | -------- | ------------- | ---------------------------------------------------------------------------------------------- |
| [298](archive/298-admin-integrity-durability.md)          | Sync sin envenenar, stores atómicos, git fail-closed, job-id durable, purge-undo honesto                     | P1        | M        | —             | DONE — 2026-12-25 (`96665a40`, `811ca77f`, `965f6b75`, `6474ae0f`, `9d6c79a8`)                 |
| [299](archive/299-storefront-order-truthfulness.md)       | Pedido solo tras abrir WhatsApp + fixture de parser para `safeScriptJSON`                                    | P1        | S        | —             | DONE — 2026-12-25 (`e37abbc7`, `bb109391`)                                                     |
| [300](archive/300-image-pipeline-perf.md)                 | Gap-fill AVIF por pares, OG a peso web, hash de contenido en CI                                              | P2        | S–M      | —             | DONE — 2026-12-25 (`942b8667`, `4243bdb0`, `0016c193`)                                         |
| [301](archive/301-service-worker-payload.md)              | SW sin icon-512 en precache y revalidación con gate temporal                                                 | P2        | S        | —             | DONE — 2026-12-25 (`ecee664a`, `e9c18e92`)                                                     |
| [302](archive/302-css-font-payload.md)                    | `.home-entry*` a la hoja de la home; Fraunces instanciada (con gate)                                         | P2        | M        | —             | DONE — 2026-12-25 (`70068e21`, `0c271366`; Step 2 aprobado: Fraunces 600/700 opsz36 + preload) |
| [303](archive/303-deps-security-hygiene.md)               | Pin wrangler, `persist-credentials`, registro veraz, fuera `anymatch`                                        | P2        | S        | —             | DONE — 2026-12-25 (`153a7fb8`, `90bfd461`, `54996ac3`, `a57899c3`)                             |
| [304](archive/304-css-what-investigate.md)                | Cadena css-what: override probado o riesgo aceptado firmado                                                  | P3        | S        | 303           | DONE — 2026-12-25 (`2e3a0db5`, Rama A: override css-what/css-select/domutils, audit prod 0)    |
| [305](archive/305-docs-gardening.md)                      | Entry docs con MCP, enmiendas ADR 0001/0003/0006, banner raíz                                                | P2        | S        | 296 F1.5, 301 | DONE — 2026-12-26 (`6a2ff965`, `33b7b29a`, `991f9ed7`)                                         |
| [306](archive/306-mcp-contract-and-price.md)              | Contrato MCP generado + precio efectivo único por paquete                                                    | P2        | M        | 296 F1.5      | DONE — 2026-12-26 (`224f0312`, `b61bc766`, `e3cb670b`)                                         |
| [307](archive/307-catalog-ops-reconciliation.md)          | CATALOG_OPS vs MCP: decisión del dueño + `by` parametrizado                                                  | P2        | S        | 296 F1        | DONE — 2026-12-26 (`c28c12dc`, `baa4f41e`; rama (a): MCP reemplaza a 295-B)                    |
| [308](archive/308-mcp-media-ingestion.md)                 | Foto de producto desde el MCP por la ruta canónica (decidir q50/q60)                                         | P2        | M        | 296 F1.5      | DONE — 2026-12-26 (`c4866caa`, `36525229`)                                                     |
| [309](archive/309-test-signal-quality.md)                 | Fuera `networkidle`, fuera `expect(true)`, mutation en el camino de dinero                                   | P2        | M        | —             | DONE — 2026-12-26 (`ce891790`, `81d49e19`, `e5d14be0`)                                         |
| [310](archive/310-waitlist-decision.md)                   | Waitlist vencida: spot-check 5 SKUs, decisión y rama honesta                                                 | P2        | S        | —             | DONE — 2026-12-26 (`908995b7`; spot-check 5/5 fuenteable, dueño eligió Retirar)                |
| [311](311-comms-reminders-signal.md)                      | Señal local de reminders: medir 2 semanas y firmar la salida                                                 | P3        | S        | —             | BLOCKED — definición + señal local; falta ventana 2 semanas en OCI (operador)                  |
| [312](archive/312-artesanales-replaces-combos.md)         | Artesanales (categoría nativa) reemplaza a Combos; banner Casa Bea; redirect `/combos/`                      | P2        | M        | —             | DONE — 2026-12-25 (`1c332395`, `2a4d4b85`)                                                     |
| [313](archive/313-al-mayor-encargo.md)                    | Al Mayor: compra planificada solo contra pedido, despachos miércoles y sábado                                | P2        | M        | 312           | DONE — 2026-12-25 (`1c332395`, `e0ca84ce`, `10099aad`, `a58f1568`, `9be3df1b`)                 |
| [314](archive/314-alcoholes-hub.md)                       | Hub «Alcoholes» noindex + subnavegación entre categorías de alcohol (incluye Rones)                          | P3        | S        | —             | DONE — 2026-12-25 (`1c332395`, `231e6b1d`, `f2d39109`)                                         |
| [315](archive/315-upload-jpg-to-webp-avif.md)             | Subida de JPG en el Content Manager → WebP (480) + AVIF normalizados de verdad; tests de los jobs            | P2        | S        | —             | DONE — 2026-12-19 (`b42f1f2d`, `643be569`)                                                     |
| [316](archive/316-category-key-integrity.md)              | Integridad producto → categoría: no renombrar claves en uso, validar referencias al publicar y en pre-commit | P1        | S        | —             | DONE — 2026-12-19 (`b42f1f2d`)                                                                 |
| [317](archive/317-categorias-vitrina-ux.md)               | Content Manager: Categorías, Subcategorías, Grupos y Vitrina usables y correctos                             | P1        | M        | 316           | DONE — 2026-12-24 (`67505b64`, `8e45ce50`, `a0741d5e`)                                         |
| [318](archive/318-productos-conflictos-medios-usables.md) | Content Manager: Productos, Conflictos y Medios usables y correctos                                          | P1        | M        | 317           | DONE — 2026-12-25 (`d78f5236`, `ad55230e`, `ead82b79`, `bab84a42`)                             |

### Orden de ejecución recomendado (Auditoría 14)

298 (desde `main`, sin workspace MCP: el MCP hereda git fail-closed,
stores atómicos y el job-id durable) → **296 Fase 1.5** (dueño, dentro
del 296; es el commit que deja verde la Fase 1 en clon limpio) → 299,
300, 303 → 304 → 301, 302 → 305, 306, 307, 308 → 309 → 310, 311 (los dos
últimos gated por disponibilidad del dueño, en cualquier orden).

### Dependencias (Auditoría 14)

- 304 consume el formato de overrides/registro que deja el 303.
- 305 requiere la Fase 1.5 commiteada (indexar un workspace inexistente
  es ficción) y el bump de versión del 301 para la tabla del ADR 0006.
- 306/308 requieren el workspace MCP commiteado y verde; 307 requiere la
  Fase 1 del 296 landed para reconciliar contra código real.
- 310/311 son decisiones del dueño con código contingente: sin respuesta
  registrada, su entregable honesto es BLOCKED con la pregunta y la
  evidencia parcial, nunca una rama elegida por el executor.

### Considerados y rechazados / sin plan (Auditoría 14)

- **Defectos del MCP como planes numerados**: rechazado por el advisor
  (artefacto sin commitear). Van como Fase 1.5 dentro del plan 296, con
  evidencia rojo→verde en la misma rama.
- **`service-worker.js` raíz vs copia pública trackeada**: ya rechazado
  en la Auditoría 10 (esta misma tabla histórica lo registra); el plan
  294 además exige igualdad byte a byte. No reabrir sin evidencia nueva.
- **Deduplicar `/` y `/index.html` del precache**: falso positivo —
  claves distintas y `/index.html` es el fallback offline (`service-worker.js:306`).
- **Coverage del admin en `ci.yml` (TEST-05)**: sin acción. Verificado:
  el admin no importa código raíz y `admin.yml` corre `--coverage` en
  todo push `admin/**`, que es donde vive su cobertura; el hueco del
  plan 289 era de la suite raíz, ya cerrado.
- **Controles positivos para `sw-forbidden`/`image-size-check`**: el
  trigger del diferido (plan 293) no disparó — patrones intactos desde
  el 2026-10-18. Sigue en DEFERRALS.
- **Fundir `storefront-refinement.css` en `global.css`** (TD-05 completo),
  **split del CSS admin de 2.234 líneas** (TD-06), **god pages post-297**
  (TD-07), **seguir extrayendo `storefront.js`** (TD-08) y **split de
  `catalog.ts`** (TD-09): reales pero sin plan ahora — esfuerzo L/riesgo
  MED-ALTO justo tras el revamp, sin gate medido que los justifique hoy.
  El 302 salva el subconjunto medido (`.home-entry*` con match cero) y
  deja el resto diferido con trigger.
- **Paginación server-side de `GET /history` y `catalog_overview`**:
  impacto actual de milisegundos en localhost; diferido en el plan 300/306
  según superficie. Reabrir con un consumidor remoto o crecimiento del
  historial.
- **Paralelizar gates locales (DX-07)**: sin medición de tiempos en esta
  auditoría estática y con riesgo de semántica de salida; medir primero.
- **Convergencia TS6/TS7**: explícitamente no recomendable (peers
  bloquean); el 303 solo actualiza el texto de la política.
- **Spike 2.0 de pricing (DIR-03)**: ya es el gate de la Fase 2 del plan
  296; no se duplica como plan numerado — se ejecuta dentro del 296.
- **Checklist móvil en dispositivo (plan 251)**: acción del operador con
  su teléfono, no trabajo de agente. Queda en DEFERRALS hasta que corra.

### Reaperturas: cierres anteriores que resultaron falsos (Auditoría 13)

- **Plan 119 (LCP)**: su criterio era `grep -c 'fetchpriority="high"'` sobre
  HTML minificado en una sola línea, que siempre devuelve 1. La home emite 19.
  Lo reabre el **286**, cuyo contrato cuenta coincidencias, no líneas.
- **Plan 219 (precios vivos en checkout)**: la garantía solo cubría productos
  renderizados como tarjeta en la página actual. Lo reabre el **282**.
- **Auditoría 12, "correcciones del carrito con tests honestos"**: el test de
  "repetir pedido conserva descuentos" usaba un pedido construido a mano, con
  una forma que el escritor real (`recordOrder`) no produce. Lo reabre el
  **283**, con un test de ida y vuelta real.
- **Lección para executors**: todo criterio de "done" debe poder fallar.
  Cuenta coincidencias y no líneas, usa ida y vuelta real en lugar de
  fixtures a mano, y aplica una sonda negativa a cada guard nuevo.

### Considerados y rechazados / sin plan (Auditoría 13)

- **4 vulnerabilidades de producción en el `npm audit` local**: eran un
  artefacto del checkout atrasado. En `origin/main` hay 0 (Dependabot ya
  actualizó zod, fastify, undici y fast-uri).
- **TS7 en la raíz**: sigue bloqueado; `typescript-eslint` 8.72.2 declara
  `typescript <6.1.0`.
- **PERF-03 (workers de Playwright en CI)**: ahorro de ~30 s con riesgo de
  flake en los specs visuales. Opcional, sin plan.
- **PERF-04 (caché de `node_modules`)**: el plan 189 ya lo rechazó; la nueva
  medición (restore de 2 s frente a reify de 37 s) solo justifica investigar.
- **TD-02 (`product-data-guard` duplica el build de `ci.yml`)**: costo bajo
  y fuera del camino crítico. Se registra como Deferred del 284.
- **DX-03 / TEST-02 (`validate` no es superconjunto de CI)**: no hay costo
  observado, porque el flujo real de catálogo no corre comandos locales.
  Veredicto: no vale la pena por ahora.
- **COR-S-07 (personalización y companions casi inertes)**: requiere una
  decisión del dueño sobre si esas funciones siguen. Sin plan.
- **TD-05 (retirar `data/categories.json`)** y **TD-09 (`migrate-catalog` en
  el preflight)**: se registran como Deferred del 292.
- **TD-10 (`checkJs` en el JS del storefront)**: valor incierto y backlog de
  errores desconocido. Sin plan.
- **DEP-06 (sin PRs de patch de Dependabot desde el 21-oct)**: la causa es
  desconocida. Hay que investigarlo en la UI de Dependabot (requiere al
  dueño), no en el repo.
- **Ítems ya cubiertos por la PR #539 de Dependabot** (15 minors, CI verde):
  astro 7.4, lighthouse 13.6 y markdownlint-cli2 0.24. No se planifican;
  fusiónala.
- **Recordatorio**: la fila "Waitlist re-enable" de DEFERRALS vence en
  2026-12. Todavía no se planifica.

### Alcance no auditado (Auditoría 13)

- Builds, E2E y Lighthouse no se ejecutaron. La auditoría fue de solo
  lectura, salvo `npm audit`, la API de `gh` y `curl -I` en vivo.
- Comportamiento en dispositivos reales.
- Configuración del panel de Cloudflare (WAF, zona y HSTS de zona).
- Logs internos de los jobs de Dependabot.
- `_archive/` y `docs/audit/`.

---

## Auditoría 12 — 2026-10-18 (`/improve deep`, commit `97b21096`)

Auditoría completa (9 categorías, 9 subagentes paralelos, profundidad
"very thorough") sobre el árbol post-planes 215–217 y los fixes del carrito
del 18-oct. Todos los hallazgos fueron **vetados contra fuente por el
advisor** (cada plan cita código leído y verificado directamente; los
duplicados entre subagentes se consolidaron: `DEP-02=SEC-01`,
`DX-01=DOCS-01`, `DX-02=DOCS-05`, `SEC-05=COR-06`). Una pasada adversarial
del subagente `advisor` revisó el batch antes de escribir los planes y sus
correcciones se aplicaron: la rehidratación del carrito es **in-memory**
(sin reescribir storage), las fuentes usan **un solo archivo con las cinco
faces intactas** (sin preload), y el entry-split quedó **gateado por
medición** (≥10 KB gz o se registra como rechazado). Nota de honestidad:
el advisor no ejecutó builds/tests durante el recon — todas las filas de
comandos de los planes son `declared`; el baseline real lo establece el
primer paso de cada plan.

**Estado (cierre 2026-10-18)**: **completa — 36/36 planes archivados**
(218–253; el 247 cerró con veredicto **REJECTED** por medición: ahorro
< gate de 10 KB gz — ver su nota y la condición de reapertura). Diferidos
vivos con condiciones de reapertura:
[`docs/operations/DEFERRALS.md`](../docs/operations/DEFERRALS.md).

| Plan                                                | Título                                                          | Prioridad | Esfuerzo | Depende de    | Estado                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------- | --------------------------------------------------------------- | --------- | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [218](archive/218-sw-hardening.md)                  | SW: kill-switch real + seed estático + streaming                | P1        | S–M      | —             | DONE — 2026-10-18 (`e6c0c7cd`, worktree `advisor/218-sw-hardening`; merged a main `03fef03e`; revisión aprobada; e2e 82p/2s)                                                                                                                                                                                                                                                    |
| [219](archive/219-cart-trust-contract.md)           | Carrito: una semántica de duplicados + precios vivos (memory)   | P1        | M        | —             | DONE — 2026-10-18 (`b2f09bb8`, worktree `advisor/219-cart-trust-contract`; merged a main `a6ba6f86`; revisión aprobada; 27/27 e2e, focused 62/62)                                                                                                                                                                                                                               |
| [220](archive/220-media-workbench.md)               | Media: cancel real + apply sin split + staging 0700             | P1        | M        | —             | DONE — 2026-10-18 (`d40df4b7`, worktree `advisor/220-media-workbench`; merged a main `8f0f20bc`; revisión aprobada; focused 25/25, admin 788)                                                                                                                                                                                                                                   |
| [221](archive/221-product-filter-parity.md)         | Un contrato de filtros para lista/bulk/export CSV               | P1        | M        | —             | DONE — 2026-10-18 (`231420ce`, worktree `advisor/221-product-filter-parity`; merged a main `962e72fc`; revisión aprobada; focused 25/25, admin 800)                                                                                                                                                                                                                             |
| [222](archive/222-images-workflow.md)               | images.yml: paso muerto + trigger y auto-commit acotados        | P1        | S        | —             | DONE — 2026-10-18 (`9c392a03`, worktree `advisor/222-images-workflow`; merged a main `e073939e`; revisión aprobada; contrato + discriminación probados; root 420/admin 800)                                                                                                                                                                                                     |
| [223](archive/223-remote-mode-hardening.md)         | Modo remoto: credencial por sesión + health gateado + env truth | P2        | S        | —             | DONE — 2026-10-18 (`d2de865e`, worktree `advisor/223-remote-mode-hardening`; merged a main `0b8dcb45`; revisión aprobada; focused 11/11, admin 808)                                                                                                                                                                                                                             |
| [224](archive/224-git-porcelain-renames.md)         | Parser git: renames/copies (R/C)                                | P2        | S        | —             | DONE — 2026-10-18 (`9fda17fe`, worktree `advisor/224-git-porcelain-renames`; merged a main `c927f149`; revisión aprobada; focused 28/28, admin 812)                                                                                                                                                                                                                             |
| [225](archive/225-ci-hardening.md)                  | CI: pin fetch-metadata + inputs por env + provenance gate       | P2        | S        | —             | DONE — 2026-10-18 (`c9d18368`, worktree `advisor/225-ci-hardening`; merged a main `18e9f4c3`; revisión aprobada; pin v3.1.0 SHA; suites 6/6)                                                                                                                                                                                                                                    |
| [226](archive/226-env-surface-truth.md)             | Superficie env: 5 vars nuevas, 3 muertas, doc veraz + guard     | P2        | S        | 223           | DONE — 2026-10-18 (`1dd5552d`, worktree `advisor/226-env-surface-truth`; merged a main `c60235f8`; revisión + ronda REVISE por comment raíz; guard con control negativo)                                                                                                                                                                                                        |
| [227](archive/227-admin-dx-coverage.md)             | Lint/typecheck admin sin huecos + editor configs retirados      | P2        | S–M      | —             | DONE — 2026-10-18 (`192f8708`, worktree `advisor/227-admin-dx-coverage`; merged a main `e59169f9`; r2: test-typecheck retirado a registro; lint widening cubierto y probado; 2 deudas registradas en 250)                                                                                                                                                                       |
| [228](archive/228-zod-deprecations.md)              | Zod v4: formatos top-level (6 usos deprecados)                  | P2        | S        | —             | DONE — 2026-10-18 (`70cc72b9`, worktree `advisor/228-zod-deprecations`; merged a main `815cce43`; revisión aprobada; equivalencia probada por fuente+probe; focused 62/62)                                                                                                                                                                                                      |
| [229](archive/229-admin-client-coverage.md)         | 15 fetch crudos → cliente tipado + guard de contrato            | P2        | M        | 227, 252 (✓)  | DONE — 2026-10-18 (`bbb9a06f`, worktree `advisor/229-admin-client-coverage`; merged a main `ad738701`; 2.º despacho tras 252; 19 métodos, guard con allowlist justificada 2 entradas, e2e 3+3+29+17; hallazgos preexistentes → planes 253 y addendum 238)                                                                                                                       |
| [230](archive/230-comms-correctness.md)             | Comms: repeat ad-hoc, teléfonos, persistencia, URLs, 500        | P2        | M        | —             | DONE — 2026-10-18 (`6536110e`, worktree `advisor/230-comms-correctness`; merged a main `94493e36`; revisión aprobada; focused 46/46, e2e 9/9, admin 825)                                                                                                                                                                                                                        |
| [231](archive/231-test-gaps-batch.md)               | Tests: encodeCart, PII draft, cliente comms, checkout, handoff  | P2        | M        | 219, 230      | DONE — 2026-10-18 (`e9edf179`, worktree `advisor/231-test-gaps-batch`; merged a main `b46271a9` tras resolver conflicto con 229 en clientIntegration.test.ts; 6 commits; coverage raíz 434/434 y umbrales no vacíos)                                                                                                                                                            |
| [232](archive/232-docs-drift-batch.md)              | Docs: remote mode, AGENTS, src/js, CODEBASE_MAP, release flow   | P2        | S–M      | —             | DONE — 2026-10-18 (`5e49a6f9`, worktree `advisor/232-docs-drift-batch`; merged a main `83b3ea95`; revisión + ronda REVISE (rutas SW vivas); markdownlint 75/75, active-surfaces 11/11)                                                                                                                                                                                          |
| [233](archive/233-build-contract-ci.md)             | Suites build-contract en CI (post-build)                        | P2        | M        | —             | DONE — 2026-10-18 (`bfe0b485`, worktree `advisor/233-build-contract-ci`; merged a main `38442083`; revisión aprobada; 5 suites 7/7 contra build real; rama skip confirmada)                                                                                                                                                                                                     |
| [234](archive/234-fonts-single-file.md)             | Fuentes: un archivo variable detrás de las 5 faces              | P2        | S        | —             | DONE — 2026-10-18 (`cc9d65cf`, worktree `advisor/234-fonts-single-file`; merged a main `6966cf7f`; revisión aprobada; md5 idéntico, 1 woff2, build+guardrails+test+e2e verdes)                                                                                                                                                                                                  |
| [235](archive/235-image-variants-lifecycle.md)      | Variantes: prune recursivo + widths alineados + limpieza        | P2        | S–M      | —             | DONE — 2026-10-18 (`c2e2e1bd`, worktree `advisor/235-image-variants-lifecycle`; merged a main `2043c219`; dist −62.5 MB, repo −2364 archivos; premise mismatch documentada (writer de image_variants ya retirado); e2e 83p/2s)                                                                                                                                                  |
| [236](archive/236-ssr-anchor-test.md)               | Pin de anclas SSR `/p/<sku>/`                                   | P2        | S        | 233           | DONE — 2026-10-18 (`64ca9e94`, worktree `advisor/236-ssr-anchor-test`; merged a main `b1d62177`; revisión + REVISE (guard de 6 archivos); ramas fail/skip probadas)                                                                                                                                                                                                             |
| [237](archive/237-breadcrumb-slug.md)               | Breadcrumb por slug, no por key                                 | P3        | S        | —             | DONE — 2026-10-18 (`11913219`, worktree `advisor/237-breadcrumb-slug`; merged a main `66113a6d`; revisión aprobada; 30/30 con caso slug≠key; build:fast falla por AVIF preexistente, HTML verificado)                                                                                                                                                                           |
| [238](archive/238-ci-dx-hygiene.md)                 | CI/DX: playwright docs, pins, setup-node, timeouts, lizard      | P3        | S        | 222, 225, 233 | DONE — 2026-10-18 (`c8d5c738`, worktree `advisor/238-ci-dx-hygiene`; merged a main `4f42e8b4`; revisión directa del branch (8 commits) + delta R7 (ignores ESLint, 2388→258 problems con dist presente); lint:md 0)                                                                                                                                                             |
| [239](archive/239-dead-surface-cleanup.md)          | Limpieza: assets/css, dataAttributes muerto, folds              | P3        | S–M      | 231, 232      | DONE — 2026-10-18 (`78d9f589`, worktree `advisor/239-dead-surface-cleanup`; merged a main `b77ea1d7`; CSS legacy fuera (−2986 líneas, HTML byte-idéntico 171 archivos), atributos únicos, fold canónico (2.º raw encontrado extra); 5/5+11/11)                                                                                                                                  |
| [240](archive/240-comms-page-split.md)              | Split CommsPage (paneles + hook), sin cambio de conducta        | P3        | M        | 230, 231      | DONE — 2026-10-18 (`824d50a2`, worktree `advisor/240-comms-page-split`; merged a main `f356d459`; 1434→170 líneas; hooks one-for-one verificado por diff mecánico; e2e 10/10 re-ejecutado)                                                                                                                                                                                      |
| [241](archive/241-admin-bundle-split.md)            | Admin: rutas lazy + zod fuera del bundle browser                | P3        | S        | 240           | DONE — 2026-10-18 (`6a116ec5`, worktree `advisor/241-admin-bundle-split`; merged a main `0f97840f`; 16 chunks, inicial 168.6→143.2 gz, 12 rutas lazy; zod en el borde de constantes (resto: usos reales → fila en 250); manualChunks función por Vite 8; e2e 10/10)                                                                                                             |
| [242](archive/242-admin-page-hooks.md)              | useResource/useFeedback + labels compartidos                    | P3        | M        | 229, 240      | DONE — 2026-10-18 (`8c3127db`, worktree `advisor/242-admin-page-hooks`; merged a main `70e7fa9a`; MediaPage useState 17→9, identidad de labels probada, 3 desvíos documentados (actionError prioridad, reload promesa runtime, mounted ref); admin 877, e2e media 3/3 + operador 30/30; e2e:changes bloqueado por puerto 3102 ajeno)                                            |
| [243](archive/243-createapp-decompose.md)           | createApp: registro de rutas extraído                           | P3        | M        | 223, 229      | DONE — 2026-10-18 (`033a52f5`, worktree `advisor/243-createapp-decompose`; merged a main `a509444d`; 17 registros con orden idéntico probado, AppDeps tipado, boundary net 22/22; desvío de métrica: app.ts 432 vs ≤220 — floor real bajo las restricciones del plan)                                                                                                           |
| [244](archive/244-tools-logger-migration.md)        | Logger de tools: guardrails + preflight chain + lint            | P3        | S–M      | 239           | DONE — 2026-10-18 (`b31bdc9d`, worktree `advisor/244-tools-logger-migration`; merged a main `f83e5d80`; 12 archivos, no-console con sonda negativa, stdout-consumers verificados; root 457+8skip, admin 850)                                                                                                                                                                    |
| [245](archive/245-cart-controller.md)               | Extraer cart controller de initStorefront                       | P3        | L        | 219, 231      | DONE — 2026-10-18 (`4d49a17f`, worktree `advisor/245-cart-controller`; merged a main `4aa4fdf3`; 21 reglas pineadas, byte-check mecánico, e2e 84p; desvío de métrica: initStorefront 479 (target 300) — handlers DOM fuera por STOP del plan, registrado en 250)                                                                                                                |
| [246](archive/246-asset-sync-incremental.md)        | sync-data incremental (sin rm+cp de 116 MB)                     | P3        | S–M      | —             | DONE — 2026-10-18 (`49df20f0`, worktree `advisor/246-asset-sync-incremental`; merged a main `f5dfb578`; 2.ª corrida 0/0, warm 278→125 ms, byte-audit 2428/0/0/0; tolerancia mtime 1 ms documentada)                                                                                                                                                                             |
| [247](archive/247-entry-split-measure.md)           | Entry-split: medir primero, gate 10 KB gz (puede ser REJECTED)  | P3        | S/M      | —             | DONE — 2026-10-18 (`04b0f15e`, worktree `advisor/247-entry-split-measure`; merged a main `824c83be`; **REJECTED con números**: ahorro ≈1.4 KB gz vs gate 10 KB (7.5×); CSS es el costo real (15% usado en /impresiones); LH baseline /impresiones 86/100/100/100; reopen en 250)                                                                                                |
| [248](archive/248-durable-scheduled-publication.md) | Publicación programada durable (adoptar diseño 212)             | P2        | M        | —             | DONE — 2026-10-18 (`af2e2fdf`, worktree `advisor/248-durable-scheduled-publication`; merged a main `a39de475`; outbox + claim-before-fire + recovery con evidencia (SHA/idempotencia); exactly-once probado en 8 tests; admin 867, e2e 30/30)                                                                                                                                   |
| [249](archive/249-printing-share-discovery.md)      | Impresiones: OG propio + monitor + SearchAction                 | P2        | S        | —             | DONE — 2026-10-18 (`0cc16b21`, worktree `advisor/249-printing-share-discovery`; merged a main `2ef0519e`; arte OG **distinto** (banda IMPRESIONES/FOTOCOPIAS vía mecánica category-OG), monitor+contrato, SearchAction a /buscar/?q=; además arregló el MD060 que tenía CI rojo; lint:md 75/0)                                                                                  |
| [250](archive/250-deferrals-register.md)            | Registro de diferidos con condiciones de reapertura             | P3        | S        | 247, 248      | DONE — 2026-10-18 (`7a8cb1dd`, worktree `advisor/250-deferrals-register`; merged a main `5280dae4`; `docs/operations/DEFERRALS.md` con 17 filas abiertas + 1 resuelta, todas verificadas contra fuente)                                                                                                                                                                         |
| [251](archive/251-admin-mobile-spike.md)            | Spike: camino móvil del admin/comms (PWA)                       | P3        | M        | 223           | DONE — 2026-10-18 (`a39b07a9`, worktree `advisor/251-admin-mobile-spike`; merged a main `ce40d1c6`; STOP diseñado: `publicDir:false` → placement = decisión del reviewer → opción A aplicada (manifest + icons + MIME + link, reversible); MOBILE.md con veredicto "viable, sin bloqueantes de arquitectura" + 7 preguntas con dueños; fila en DEFERRALS; admin 877, web 66/66) |
| [252](archive/252-openapi-completeness.md)          | Declarar las 18 operaciones del UI en OpenAPI + guard rutas↔doc | P2        | M        | —             | DONE — 2026-10-18 (`9b822df9`, worktree `advisor/252-openapi-completeness`; merged a main `784a9ef2`; 35/35 pares declarados (18 UI + 17 más destapados por el guard), allowlist estricta, discriminación probada; focused 22/22)                                                                                                                                               |
| [253](archive/253-bodyless-content-type.md)         | POSTs sin body sin Content-Type JSON (prune/git-pull rotos)     | P2        | S        | 229           | DONE — 2026-10-18 (`10acbd16`, worktree `advisor/253-bodyless-content-type`; merged a main `f4385213`; rojo→verde con contraste with/without header; focused 14/14; notado: el handler central enmascara 4xx como NOT_FOUND → fila en 250)                                                                                                                                      |

### Orden de ejecución recomendado (Auditoría 12)

218 → 219 → 220 → 221 → 222 → 223 → 224 → 225 → 226 → 227 → 228 → 229 →
230 → 231 → 232 → 233 → 234 → 235 → 236 → 237 → 238 → 239 → 240 → 241 →
242 → 243 → 244 → 245 → 246 → 247 → 248 → 249 → 250 → 251.

### Dependencias y reglas de archivo (Auditoría 12)

- **227 antes del tramo admin** (229→230→231→240→241→242 son el orden
  L→X→F→Q→Z→V→AD: zod, cliente, comms, tests, split, bundle, hooks).
- **219 y 230 antes de 231** (congelan conducta antes de testear/refactor).
- **238 al final del grupo CI** (toca todos los workflows): 222, 225, 233
  antes.
- **232 antes de 239** (fila de CODEBASE_MAP) y **antes de 250** (índices).
- **247 y 248 antes de 250** (sus resultados son filas del registro).
- Serialización por archivo (regla de la casa): 219/245 editan
  `storefront.js`; 230/240 editan `CommsPage.tsx`; 223/243 editan `app.ts`;
  222/235 editan el pipeline de imágenes en archivos distintos (seguros en
  paralelo).
- SW: si el guardrail `sw-cache-bump` exige bump de `CACHE_CONFIG`, 218 lo
  aplica (solo si cambia el runtime del carrito); nunca editar
  `astro-poc/public/service-worker.js` a mano (lo sincroniza el build).

### Correcciones del vetado y de la pasada adversarial (Auditoría 12)

- **COR-02 (carrito)**: la rehidratación es **in-memory** (display/total/
  mensaje); escribir precios refrescados al storage podía colapsar filas
  distintas en el próximo `sanitizeCart` (el fingerprint incluye precio).
- **PERF-01 (fuentes)**: se conservan las 5 `@font-face` con sus
  `font-display` (swap/optional) y **sin preload** (diferido por 216); solo
  se dedupean los bytes a un archivo.
- **PERF-04 (entry-split)**: gateado por medición (≥10 KB gz en
  `/impresiones/` y sin regresión LH); si no, se registra REJECTED con
  números — no se re-litiga 187 sin evidencia.
- **DEP-01 ampliado**: no era 1 uso deprecado de zod sino 6 (url ×1 +
  datetime ×5) — verificado en typings.
- **IDs con namespace**: los códigos del informe (COR/PERF/DX/…) de esta
  auditoría no deben confundirse con los de la tabla histórica en
  `archive/README.md` (prefijo mental `A12-`).

### Considerados y rechazados / diferidos sin plan (Auditoría 12)

- **DEP-05** (`@astrojs/compiler-rs` duplicado en el lockfile): sin acción
  hasta que `astro-eslint-parser` adopte 0.5.x — registrado en 250.
- **DX-10** (CHANGELOG congelado): se resuelve documentando el flujo actual
  en el plan 232 (changesets queda como RFC wave-3, sin adoptar).
- **PERF-08** (batching de interacción del carrito): plan 187 ya acotó los
  hot-paths con números; se registra en 250 con condición de reapertura
  medida, no se planifica.
- **Verificado limpio (no re-auditar)**: remote-mode Host/Origen/CSRF y sus
  tests; comparación constante de credencial; redacción de logs (pino +
  tools logger); sniffing/cap/contención de media; guard CSV; preview/apply
  de import con zod; contención PII de comms (0700/0600, gitignore, fuera
  de BACKUP_FILES/ownedPaths); cero sinks HTML dinámicos en
  storefront/admin; printing client-only con `encodeURIComponent`; secret
  scan 0 hits; `npm audit --omit=dev` 0 vulnerabilidades; `data/.admin-credential`
  0600 untracked; correcciones del carrito 18-oct con tests honestos en la
  capa correcta; impresiones con suite e2e propia.

### Alcance no auditado (Auditoría 12)

Ejecución real de builds/tests/Lighthouse (auditoría read-only; los planes
marcan sus comandos como `declared`), sitio en vivo y probes de red,
estado real de Cloudflare Access/WAF/túnel OCI, comportamiento móvil en
dispositivos, `infra/cloudflare/**` más allá del WAF de bypass, y lo
listado por cada subagente (detalle en sus informes). Los helpers Python
`scripts/sarif_to_md.py` y `plans/fixtures/*.py` quedan como están
(inertes/retention).

---

## Post-auditoría 12 — diferidos ejecutables (2026-10-19)

Cola derivada de los diferidos con condición de reapertura ya cumplida
(plan 242 → CategoriesPage; plan 244 → logger batch-2; planes 235/239 →
housekeeping micro) y del registro
[`DEFERRALS`](../docs/operations/DEFERRALS.md).

**Estado (cierre 2026-10-19)**: **sección cerrada** — todas las filas de
esta tabla están DONE y archivadas (planes 254–279); registro
**15 Resolved / 5 OPEN** (todas externas: fecha,
operador, señal de uso, dispositivo, upstream); gate canónica certificada
(`validate` 0, e2e 84/2, árbol tree-clean por el 275). Olas: 254–258
(deferidos de 242/244/235), 259–260 (canary + fetch-fonts), 261–262
(4xx + steps del canary), 263 (typecheck del test-tree), 265 (DOM
handlers), 266 (DEP-05), 267 (phantoms), 268 (audit dev), 269 (cart
batching), 270 (CSS split, rechazado con números), 271 (zod lazy), 272
(changesets retirado), 273 (a11y 100), 274 (e2e lazy form), 275
(tree-clean), 276 (doc-gardening), 277 (allowlist stale), 278 (flake
CI del dev-server), 279 (frescura de AGENTS).

| Plan                                          | Título                                                          | Prioridad | Esfuerzo | Depende de    | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | --------------------------------------------------------------- | --------- | -------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [254](archive/254-categories-page-hooks.md)   | CategoriesPage → useResource/useFeedback                        | P3        | S–M      | 242 (✓)       | DONE — 2026-10-19 (`8b4fb9b8`, worktree `advisor/254-categories-page-hooks`; merged a main `db7cdb5e`; 21→17 useState, tests web intactos 66/66, smoke 15/15 + operador 30/30 re-ejecutados; undo/redo preservado; desvío heredado del 242 documentado)                                                                                                                                                                                                                                              |
| [255](archive/255-tools-logger-batch2.md)     | Logger de tools batch-2 (~39 archivos)                          | P3        | M        | 244 (✓)       | DONE — 2026-10-19 (`a64dab51`, worktree `advisor/255-tools-logger-batch2`; merged a main `1ffcd4bd`; 41/41 clasificados: 33 migrados + 5 payload→stdout + 1 payload con console mockeado + 2 exclusiones fijas; ratchet `tools/**` con sonda negativa re-probada; tests espejo 24/24, guardrails/lint/tests verdes)                                                                                                                                                                                  |
| [256](archive/256-housekeeping-micro.md)      | Micro: recheck del 235 (allowlist) + docs del 239               | P3        | XS–S     | 235, 239 (✓)  | DONE — 2026-10-19 (`d159da66`, worktree `advisor/256-housekeeping-micro`; merged a main `c2bab164`; allowlist **KEEP** con recheck independiente del reviewer: sin la entrada exit 1 con 1.956 huérfanos, con ella 0; docs post-239 corregidos; fila del registro movida a Resolved)                                                                                                                                                                                                                 |
| [257](archive/257-vite-dev-proxy.md)          | Dev-server: proxy `/api` → `/api/v1` (SPA arranca)              | P3        | XS       | —             | DONE — 2026-10-19 (`cb6c11c2`, worktree `advisor/257-vite-dev-proxy`; merged a main `93c0ab1b`; fix de una línea; repro previo (módulo → Fastify 404, SPA muerto) y verificación en vivo del reviewer (module 200 `text/javascript`, health proxied 200 JSON); fila 17 del registro → Resolved)                                                                                                                                                                                                      |
| [258](archive/258-e2e-typecheck.md)           | Typecheck de specs e2e: 19 → 0 + cableado permanente            | P3        | S        | —             | DONE — 2026-10-19 (`fe2db641`, worktree `advisor/258-e2e-typecheck`; merged a main `f6781eb5`; 19→0 verificado por el reviewer (tsc exit 0), `typecheck:e2e` cableado dentro de `typecheck`, e2e focused 2/2 y suites re-corridas; fila 10 del registro → Resolved; conflicto con 257 resuelto conservando ambas filas)                                                                                                                                                                              |
| [259](archive/259-canary-env-pass.md)         | Canary: env-pass de `needs.*.outputs` en el probe               | P3        | XS       | —             | DONE — 2026-10-19 (`63734902`, worktree `advisor/259-canary-env-pass`; merged a main `774e2c39`; fix quirúrgico + sweep YAML-aware del reviewer (RUN_NEEDS_HITS: NONE); fila 16 del registro → Resolved; observación fuera de scope: `steps.*.outputs` inline restantes en el mismo job → candidato a micro-fix)                                                                                                                                                                                     |
| [260](archive/260-fetch-fonts-remote.md)      | `fetch-fonts`: extractor de comillas + UA moderna (remoto)      | P3        | S        | —             | DONE — 2026-10-19 (`8c6bbad7`, worktree `advisor/260-fetch-fonts-remote`; merged a main `c7821770`; remoto → md5 `cd56e2ec…` byte-idéntico al woff2 commiteado (repro + re-corrida local del reviewer); copy local no-vacuous probada; fila 11 del registro → Resolved; conflicto con 259 resuelto conservando ambas filas)                                                                                                                                                                          |
| [261](archive/261-4xx-error-code.md)          | Envelope 4xx: preservar el code real (fila 13)                  | P3        | S        | —             | DONE — 2026-10-19 (`36168175`, worktree `advisor/261-4xx-error-code`; merged a main `105c1ec6`; before/after: 400 `NOT_FOUND` → `FST_ERR_CTP_EMPTY_JSON_BODY` real; sonda raw nueva + suites verdes (878); fila 13 del registro → Resolved)                                                                                                                                                                                                                                                          |
| [262](archive/262-canary-steps-env-pass.md)   | Canary: env-pass de `steps.*` en bloques bash                   | P3        | XS       | 259           | DONE — 2026-10-19 (`7e495126`, worktree `advisor/262-canary-steps-env-pass`; merged a main `485cb0b3`; R1 tras STOP correcto (los 5 `github.*` del metadata quedan por decisión del 225, documentados); construction-check JSON/echo idénticos; sweep del reviewer steps/job=0)                                                                                                                                                                                                                      |
| [263](archive/263-admin-test-typecheck.md)    | Typecheck del árbol de tests del admin: 145 → 0 + cableado      | P2        | L        | 227           | DONE — 2026-10-19 (`87638ed8`, worktree `advisor/263-admin-test-typecheck`; merged a main `f5a706b5`; 145 reales medidos → 0 sin flags; TS7 sin `baseUrl` (paths relativos); waves A–D con suite 878 verde por wave; 3 toques src **type-only** justificados; `typecheck:test` cableado en script + `admin.yml`; fila 9 → Resolved)                                                                                                                                                                  |
| [265](archive/265-storefront-dom-handlers.md) | Storefront: DOM handlers de `initStorefront` (diferido del 245) | P3        | M        | 245           | DONE — 2026-10-19 (`7058a471`, worktree `advisor/265-storefront-dom-handlers`; merged a main `867e44d8`; `createDomHandlers` (39 deps inyectadas, sin globales), 65 reglas caracterizadas (todos→tests), byte-diff 10/10, `initStorefront` **479→244**, e2e 84p/2 skip; fila 14 → Resolved (11 Resolved / 8 OPEN))                                                                                                                                                                                   |
| [266](archive/266-dep05-compiler-rs.md)       | DEP-05: dedupe de `@astrojs/compiler-rs` (condición cumplida)   | P3        | S        | —             | DONE — 2026-10-19 (`617d142d`, worktree `advisor/266-dep05-compiler-rs`; merged a main `8199bb09`; duplicado 0.3.2+0.5.1 → **0.5.2 única** (patch nuevo dentro de rangos, desviación justificada); churn contenido (26 entradas del subárbol); `npm ci` reproducible (md5 del lock estable); lint byte-idéntico; DEP-05 → Resolved)                                                                                                                                                                  |
| [267](archive/267-openapi-phantoms.md)        | Phantoms OpenAPI: doc→rutas + guard bidireccional               | P3        | S        | 252           | DONE — 2026-10-19 (`f321567e`, worktree `advisor/267-openapi-phantoms`; merged a main `eb514a60`; 3 GETs phantom fuera (16 hunks → `get?: never`, −72/+3); guard inverso con allowlist **estricta** de 1 (`POST /preview/build`, flag-gated) + sonda negativa; admin 879; fila 12 → Resolved (10 Resolved / 9 OPEN))                                                                                                                                                                                 |
| [268](archive/268-audit-remediation.md)       | Audit dev-tooling: fix de qs + gaps upstream aceptados          | P3        | XS–S     | 266           | DONE — 2026-10-19 (`1db81a76`, worktree `advisor/268-audit-remediation`; merged a main `022a295e`; dev **10→9** (qs 6.15.2→6.16.1, churn de 5 paquetes), prod sigue **0**; 9 residuales sin parche upstream registrados como riesgo aceptado con evidencia; `npm ci` reproducible; lint byte-idéntico)                                                                                                                                                                                               |
| [269](archive/269-cart-batching.md)           | Cart batching: medir el coste por click del bundle (PERF-08)    | P3        | M        | 245, 265      | DONE — 2026-10-19 (`720e8f38`, worktree `advisor/269-cart-batching`; merged a main `991c2104`; **GATE PASS** (proyección 10,4 ms / 57,7% del TaskDuration; los flushes eran 85–93% del click) → implementado: 4→1 flushes y 8→2 escrituras por bundle, spec 21→25, e2e 28+84p, A/B dist −22,7% TaskDuration (caveat honesto: por debajo del brazo de 8 ms por ruido del sandbox; dev −39%); LH home 68-69/97/100/100 **preexistente** < barra 70 (color-contrast) sin regresión; PERF-08 → Resolved) |
| [271](archive/271-zod-lazy-productform.md)    | Zod fuera del bundle inicial: ProductForm lazy (decisión)       | P3        | S        | 241           | DONE — 2026-10-19 (`dc830c94`, worktree `advisor/271-zod-lazy-productform`; merged a main `f6baca33`; entry **159,9→58,5 KB raw** (−101,4 KB; gzip 44,4→16,1 kB); zod solo en el chunk lazy `schemas-*.js`; `ProductForm.tsx` byte-idéntico; admin 879 + e2e 30/30 + web 66/66 re-ejecutado; fila → Resolved)                                                                                                                                                                                        |
| [272](archive/272-retire-changesets.md)       | Retiro del cableado inerte de changesets (decisión)             | P3        | XS–S     | 145, 238      | DONE — 2026-10-19 (`e850d7cd`, worktree `advisor/272-retire-changesets`; merged a main `8fe35aea`; **NO adoptado** (decisión Sr. Engineer: sin consumidores de versiones, deploy continuo, direct-to-main); workflow + `.changeset/` + script + devDep fuera (−24 paquetes, churn 350/0), fila del mapa de workflows y docs actualizadas, `npm ci` reproducible; fila A12-DX-10 → Resolved con condición de reapertura)                                                                              |
| [273](archive/273-a11y-contrast.md)           | A11y: color-contrast AA + audit page-aware (barra 187)          | P2        | S–M      | 187, 239      | DONE — 2026-10-19 (`a2f2d5c8`, worktree `advisor/273-a11y-contrast`; merged a main `2c4c2071`; **a11y 100 en home, /impresiones/, /c/bebidas/ y /404** (2 pares 4.27→7.64 con `var(--primary-color)` + `h2.sr-only` de sección; R1 tras STOP correcto por `heading-order`); tool `--path` con labels por página; re-audit del reviewer 1.0 en home y categoría; e2e 84/2 + visuales 7 + lint)                                                                                                        |
| [274](archive/274-products-lazy-e2e.md)       | E2E del form lazy de productos (frontera del 271)               | P3        | S        | 271           | DONE — 2026-10-19 (`f079bfa0`, worktree `advisor/274-products-lazy-e2e`; merged a main `93f52ee8`; harness de escritura espejo de scope (config :3106 + server reusado, CI matrix, script), spec alta+edición **2/2** con **cero errores de consola** y chunk `ProductForm-*.js` pedido **solo tras el click** (pre-click vacío, asertado); default 30 y scope 17 intactos; `data/` real intacto)                                                                                                    |
| [275](archive/275-build-tree-clean.md)        | Build tree-clean: assets generados + guard de untracked         | P3        | S        | 235, 239, 249 | DONE — 2026-10-19 (`ead199dc`, worktree `advisor/275-build-tree-clean`; merged a main `f9b4e02b`; 4 assets commiteados (AVIF/OG papeleria/manifest, hashes deterministas probados), guard extendido a **untracked no ignorados** (7 tests + sonda negativa), step en `ci.yml` build-and-check, **clone fresco + `build:fast` = 0**; dos builds del reviewer: árbol vacío)                                                                                                                            |
| [276](archive/276-doc-gardening.md)           | Doc-gardening post-ciclo (AGENTS, superficies, matriz)          | P3        | S        | 272, 258, 274 | DONE — 2026-10-19 (`f9308cdf`, worktree `advisor/276-doc-gardening`; merged a main `b3d89499`; AGENTS fecha + rango 001–275/auditoría cerrada; ACTIVE_SURFACES: **15 workflows** reales + `deferrals` (contrato 22/22, 20 paths OK); matrix con gates 258/274/275; sweep = solo anotación histórica; lint:md 0)                                                                                                                                                                                      |
| [277](archive/277-stale-allowlist.md)         | Retirar la entrada stale del allowlist de huérfanos             | P3        | XS       | 256, 275      | DONE — 2026-10-19 (`14f3e399`, worktree `advisor/277-stale-allowlist`; merged a main `03c68696`; `allowedOrphans` vacío, warning stale desaparecido, guard 0 huérfanos / 411 refs; gate canónica sin warnings accionables)                                                                                                                                                                                                                                                                           |
| [278](archive/278-devserver-flake.md)         | Fix del flake de CI: dev-server security test (puerto)          | P2        | S        | —             | DONE — 2026-10-19 (`dcba3f24`, worktree `advisor/278-devserver-flake`; merged a main `ce1991e0`; causa raíz: puerto pseudoaleatorio + log con el puerto configurado; fix `PORT=0` + `server.address().port` + parseo de la línea de arranque (timeout 10s/15s); 20/20 + suite raíz 879 + lint 0; sin consumidores del log)                                                                                                                                                                           |
| [279](archive/279-agents-freshness.md)        | Frescura final: rango de AGENTS.md hasta 278                    | P3        | XS       | 276, 278      | DONE — 2026-10-19 (`7d09b9dc`, worktree `advisor/279-agents-freshness`; merged a main `1dc0b4cb`; AGENTS 001–278 / 254–278; sweep limpio (solo mención histórica en el row 276); lint:md 0 + archive OK + contrato 22/22)                                                                                                                                                                                                                                                                            |
| [270](archive/270-css-split.md)               | CSS split de páginas de contenido (PERF-04, medir-primero)      | P3        | M–L      | 239, 247      | DONE — 2026-10-19 (`553fdffe`, worktree `advisor/270-css-split`; merged a main `2bd4e805`; **REJECTED con números**: set-diff 183 reglas = 8,3% del CSS → −2,8 KB gz < gate 5 KB y **+1,6 KB gz de regresión** en catálogo; offcanvas re-medido (robusto); `/pages/[slug]` byte-idéntico a categoría (`cmp`, validado por mí); cero cambios de fuente; PERF-04 → Resolved con nueva condición de reapertura)                                                                                         |

---

## Auditoría 11 — 2026-09-14 (`/improve deep`, commit `0847089c`)

Auditoría completa (9 categorías, 9 subagentes paralelos, profundidad
"very thorough") sobre el árbol con los planes 128–169 DONE y archivados y
el working tree sucio de la rama `advisor/b1-elrincon-remainder` (trabajo
"Plan 013" a medio aterrizar: preflight-hash/run-parallel + cap de import +
parking timeouts + caracterización de dinero). Hallazgos vetados contra
fuente por el advisor (cada plan cita código leído por el advisor, no el
reporte del subagente; correcciones de vetado documentadas abajo). Todos los
hallazgos net-positivos se convirtieron en planes 170–214. Nota de
honestidad: el advisor no ejecutó ningún comando de verificación durante el
recon (Hard Rules prohíben installs/builds en el árbol del usuario) — todas
las filas de comandos de los planes son `declared`, y el plan 170 establece
el baseline verde antes que cualquier otro plan.

| Plan                                                  | Título                                                 | Prioridad | Esfuerzo | Depende de    | Estado                                                                                                                                                                                                         |
| ----------------------------------------------------- | ------------------------------------------------------ | --------- | -------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [170](archive/170-land-working-tree-baseline.md)      | Aterrizar el working tree sucio + baseline verde       | P0        | S        | —             | DONE — 2026-09-14 (LAND `bff475ec` + merge `4b526127`; lint/typecheck/test/build:fast verdes en main; +sync SW `4063eb68`)                                                                                     |
| [171](archive/171-catalog-cache-miss-isolation.md)    | Clone en cache-miss del catálogo (fuga plan 105)       | P1        | S        | 170           | DONE — 2026-09-14 (miss clona; test rojo→verde; admin 643/643; nota: mitad edit() ya cerrada por plan 100)                                                                                                     |
| [172](archive/172-bulk-action-validation.md)          | Validar acciones/valores bulk + re-chequear mutados    | P1        | S        | 170           | DONE — 2026-09-14 (allowlist en rutas + default en switches + revalidación con revert y skipped; 5 tests; admin 652/652)                                                                                       |
| [173](archive/173-reorder-membership-scale.md)        | Reorder: membresía del set + escala (200/500 caps)     | P1        | S        | 170           | DONE — 2026-09-14 (set-equality 400 + archived pagination + handleReorder paging + drag full-view guard; 7 tests; admin 659/659)                                                                               |
| [174](archive/174-undo-server-snapshots.md)           | Undo desde snapshots del servidor + tolerar purgados   | P2        | M        | 170           | DONE — 2026-09-14 (entradas siempre desde result.changes + allSettled + guard vacío; 3 tests; admin 684/684)                                                                                                   |
| [175](archive/175-changeset-apply-robustness.md)      | Apply crash-safe + single-flight + idempotencia previa | P1        | M        | 170, 171      | DONE — 2026-09-14 (try/finally→failed + single-flight + pre-apply replay check; 4 tests; admin 647/647; mutationApi replay pin actualizado al contrato honesto)                                                |
| [176](archive/176-media-apply-outputs.md)             | Media apply: outputs vacíos + targets por output       | P2        | M        | 170           | DONE — 2026-09-14 (422 en outputs vacíos/múltiples + primaryOutput; multi-output imposible por contrato; staged-sharing diferido con evidencia; 2 tests; 689/689)                                              |
| [177](archive/177-admin-feedback-papercuts.md)        | Badge filtros + sync-form + feedback export/share      | P2        | S        | 170           | DONE — 2026-09-14 (badge sin baseline + form no-clobber + SSE guard + export catch + share honesto; 5 tests; 687/358 en verde)                                                                                 |
| [178](archive/178-parking-stay-caps.md)               | Parking: cap 30 noches + dead end checkout             | P2        | S        | 170           | DONE — 2026-09-14 (range-check por atributos + cap MAX_NIGHTS en submit/change + reconcile checkout.max; MAX_NIGHTS exportado; 4 tests; root 371/371)                                                          |
| [179](archive/179-cross-tab-cart-merge.md)            | Carrito cross-tab: merge en vez de last-writer-wins    | P3        | M        | 170           | DONE — 2026-09-14 (mergeCarts max-wins + storage listener con resync; sin echo-loop; 4 tests; suites en verde)                                                                                                 |
| [180](archive/180-import-preview-hardening.md)        | Import preview: credential + pre-gate + prune          | P1        | S-M      | 170           | DONE — 2026-09-14 (preview→mutation + pre-gate + delete-on-apply + cap-50; 4 tests + policy-test; admin 664/664)                                                                                               |
| [181](archive/181-state-machine-gaps.md)              | Cancel/quotepath/hash-gate/migration-lock              | P2        | S-M      | 170           | DONE — 2026-09-14 (cancel-failed false + unquote+parsePorcelainStatus + hash TOCTOU/step-guard + migration-lock DROPPED con veredicto; e2e flaky→parser determinista; 696/696)                                 |
| [182](archive/182-loopback-bypass-ip-only.md)         | Bypass loopback solo-IP + matriz de credential         | P1        | S        | 170           | DONE — 2026-09-14 (bypass solo-IP + matriz 6 filas con prueba rojo(201)→verde(401); admin 665/665)                                                                                                             |
| [183](archive/183-credential-hygiene.md)              | Credenciales e2e efímeras + redacción credential/key   | P2        | S        | 170           | DONE — 2026-09-14 (credenciales efímeras por run vía config+harness+specs, sin defaults; redacción credential/key; 3 tests; e2e real verde sin env; admin 668/668)                                             |
| [184](archive/184-security-investigate-batch.md)      | Batch investigate seguridad (7 ítems LOW)              | P3        | S        | 170           | DONE — 2026-09-14 (serialización suficiente+apex redirect sin cambios; headers+scrub+prefix+CSV-fix; holder riesgo aceptado por dueño; 699/699)                                                                |
| [185](archive/185-build-probe-memoization.md)         | Memoizar hashes OG + variant sets + hash streaming     | P2        | S-M      | 170           | DONE — 2026-09-14 (OG memo mtime-keyed + variant walk + streaming hash + CI state cache; dist byte-idéntico 4641 files; 363/696 en verde)                                                                      |
| [186](archive/186-image-pipeline-gates-parallel.md)   | Gates + pool paralelo + layout único de imágenes       | P2        | M        | 170, 185      | DONE — 2026-09-14 (gate og self-healing 2.6s→0.1s + pool acotado 2.4× probado + retiro generate-images + avif write-if-changed; avif/gap-fill sin gate por medición; dist explicado; 388/718 en verde)         |
| [187](archive/187-storefront-runtime-perf.md)         | Entrada acotada + payloads + hot-path maps             | P2        | M        | 170           | DONE — 2026-09-14 (prefetch viewport + payloads acotados + card-map + estado 2× + sync acotado + probe-cache + signals debounce; entry-split diferido con evidencia; home −2.3KB; e2e 13/13; LH 70/100/96/100) |
| [188](archive/188-admin-request-costs.md)             | Sync batch + lecturas + paginación + cache media       | P2        | M        | 170, 171      | DONE — 2026-09-14 (enqueue estable + merge-index + getAll 1-pass + push-serial veredicto; paginación/streaming/index/getById/media-TTL RECHAZADOS con medición 0.4ms/148KB; 718/718)                           |
| [189](archive/189-ci-build-cache-split.md)            | Un build compartido + caches + suites en paralelo      | P3        | M        | 170, 185      | DONE — 2026-09-15 (split root/admin verificado en CI verde; double-build y caches quedan con evidencia; mejora ~0s declarada)                                                                                  |
| [190](archive/190-sw-fetch-investigate.md)            | Investigar fetch SW + builds inline en requests        | P3        | S        | 170           | DONE — 2026-09-15 (veredictos: nav no-store KEEP 2nav/2fetch; revalidación SWR KEEP 5/5 bg; product-data KEEP; preview vía jobRunner; OG solo-build; /media 48ms→4ms; sin cambios)                             |
| [191](archive/191-release-gate-ownership.md)          | Decidir ownership selectores/planes en release gate    | P2        | S        | 170           | DONE — 2026-09-15 (D1=ADD owner-decided; release owns selectors+plans en validate order; matrix+ADR0007 al día)                                                                                                |
| [192](archive/192-web-contract-coverage.md)           | Cobertura web: page-size, categorías, cliente, 409     | P1        | M        | 170           | DONE — 2026-09-14 (page-size+paged-reorder, categoriesPage 5, clientIntegration 6 incl. live-409; reassign-API ya cubierto en 096; admin 681/681; solo tests)                                                  |
| [193](archive/193-e2e-gate-flake-parity.md)           | Gate e2e sharded + flakes + parity + mutation + floors | P2        | M        | 170           | DONE — 2026-09-15 (scripts media/scope/storefront; 0 sleeps; parity 3/3; mutación 58.2→61.8%; floors propuestos sin forzar)                                                                                    |
| [194](archive/194-write-path-unification.md)          | Unificar writes producto/categoría + table-drive edit  | P2        | M        | 170, 171, 175 | DONE — 2026-09-14 (runRegistryCommand + 12 rutas migradas + edit table-driven + resulting_revision aditivo; sin command_id sin idempotencia (decisión honesta); 719/719)                                       |
| [195](archive/195-shared-helper-dedup.md)             | Dedup undo/discount/normalización                      | P2        | M        | 170           | DONE — 2026-09-14 (undoStack extraído + discountPercent2/Int con D4 duo-precision + normalizeToken + paridad djb2 probada; getByKey intacto a propósito; 385/705 en verde)                                     |
| [196](archive/196-writer-repository-consolidation.md) | Consolidar writers + cerrar migración JsonFileRepo     | P2        | M        | 170           | DONE — 2026-09-15 (backfill main-guard + atomic writers con backup; prune documentado divergente; 3 repos PERMANENT; admin 723/723 + sync-avif 4/4)                                                            |
| [197](archive/197-client-fetch-layering.md)           | Split cliente + fetch único + ciclo de tipos           | P2        | M        | 170, 192      | DONE — 2026-09-15 (requestCore único + facade 8 módulos intacta; exportCsv vía core; openapi.csv declarado; admin 723/723)                                                                                     |
| [198](archive/198-god-module-slice-1.md)              | Split categorías/media (slice 1) + remover muertos     | P3        | M        | 170, 192, 194 | DONE — 2026-09-15 (categorías 704→4 módulos; media 663→5; shim fuera; prototipos a 211/214; resto: storefront/pages/catalog/productRoutes)                                                                     |
| [199](archive/199-utils-lockstep-census.md)           | Censo utils/lockstep (decidir, no construir)           | P3        | S        | 170           | DONE — 2026-09-15 (dualidad 3v4 sin dominio→no consolidar; _utils huérfano; lockstep sin cadencia→sin checklist)                                                                                               |
| [200](archive/200-manifest-hygiene.md)                | types-node, floors, pins, guard de rangos, Node 24     | P2        | S        | 170           | DONE — 2026-09-15 (types-node→24.13.4 cero usos-26; chrome-launcher ^1.2.1; astro ^7.1.6 con build; guard 7 rangos probado; Volta fuera, engines×3)                                                            |
| [201](archive/201-drop-duplicate-deps.md)             | Quitar playwright pelado + undici                      | P2        | S        | 170           | DONE — 2026-09-15 (bare playwright fuera, E2E 20/20; 4 ficheros a fetch nativo, fonts+test verdes, grep limpio)                                                                                                |
| [202](archive/202-tsx-production-spike-native.md)     | Promover tsx + spike type-stripping nativo             | P2        | M        | 170           | DONE — 2026-09-15 (tsx a deps con probe omit-dev; erasableSyntaxOnly; spike nativo: boot+read+write OK, veredicto KEEP tsx)                                                                                    |
| [203](archive/203-sass-use-anymatch-reeval.md)        | Sass @use + re-evaluar fork anymatch                   | P3        | M        | 170           | DONE — 2026-09-15 (@use imposible sin forkear Bootstrap — cuarentena+guard; fork anymatch fuera por registry 3.1.3, CSS idéntico)                                                                              |
| [204](archive/204-env-format-versions.md)             | Env surface + format ignores + Node/ports              | P2        | S        | 170           | DONE — 2026-09-15 (.env completo con defaults; prettierignore espejado; ports+versiones únicos, Volta fuera)                                                                                                   |
| [205](archive/205-contributor-docs-rewrite.md)        | Reescribir CONTRIBUTING/typecheck/CLAUDE               | P2        | S        | 170           | DONE — 2026-09-15 (CONTRIBUTING sin Python/node:test/src-js; CLAUDE 3 filas; AGENTS typecheck; tsconfig.typecheck fuera)                                                                                       |
| [206](archive/206-dx-loops-matrix-logs.md)            | Fast loops + matriz e2e + logs observables             | P2        | M        | 170           | DONE — 2026-09-15 (watch+fast-rule; matriz false-green probado y cerrado; correlación sin path/RUNBOOK real; logger tools; pino+doctor con contrato)                                                           |
| [207](archive/207-entry-docs-drift.md)                | Drift docs de entrada (map, structure, priorities)     | P2        | M        | 170, 205      | DONE — 2026-09-15 (mapas a módulos vivos; workspaces×3; AGENTS rango+lint; markdownlint 0)                                                                                                                     |
| [208](archive/208-ops-adr-docs-drift.md)              | Drift docs ops/ADR (runbook, SW, índice, API)          | P2        | S        | 170           | DONE — 2026-09-15 (8 ítems: runbook plans+SW, índice 0010, EDGE runner, ADR0006 refs, API pointer, pins símbolo; orden ya fijo por 191)                                                                        |
| [209](archive/209-admin-lint-local.md)                | Lint local del admin + hueco lint-staged               | P2        | S        | 170           | DONE — 2026-09-15 (admin:lint espejo de CI en lint root; staged .mjs probado; 0 errores)                                                                                                                       |
| [210](archive/210-waitlist-spike.md)                  | Spike: re-habilitar waitlist WhatsApp                  | P3        | S        | 170           | DONE — 2026-09-15 (D2=DEFERRED vigente: hide sigue, emitter inerte, e2e skipped; re-confirmar 2026-12 — ver [DEFERRALS](../docs/operations/DEFERRALS.md))                                                      |
| [211](archive/211-preview-build-route.md)             | Wirear job build+preview en publicación                | P3        | M        | 170, 198      | DONE — 2026-09-15 (ruta con flag+contención; POST=mutación justificada; UI con evidencia; loop local 6s; 740/740)                                                                                              |
| [212](archive/212-durable-schedule-spike.md)          | Spike: publicación programada durable                  | P3        | M        | 170           | DONE — 2026-09-15 (pérdida reproducida; outbox data/scheduled-publications.json + fire-late propuestos; round-trip OK; BUILD on ADOPT)                                                                         |
| [213](archive/213-csv-import-spike.md)                | Spike: import CSV round-trip                           | P3        | M        | 170, 180      | DONE — 2026-09-15 (RECHAZADO por operador: sin workflow de round-trip; re-abre si se observa conversión CSV→JSON)                                                                                              |
| [214](archive/214-incremental-typed-client.md)        | Spike: cliente tipado incremental                      | P3        | S-M      | 170, 192, 197 | DONE — 2026-09-15 (codegen dev-only npx-pinned; piloto publish+preview; freshness probada; prototipo fuera; 741/741)                                                                                           |

### Dependencias (Auditoría 11)

- **170 antes de todo lo que toque sus 12 archivos** (en la práctica, antes
  de casi todo: es el baseline; los demás planes llevan su drift check
  contra `0847089c` más el SHA de aterrizaje de 170 para esos archivos).
- **171 antes de 175, 188 y 194**: aislamiento del catálogo primero; el
  resto construye sobre su contrato.
- **175 antes de 194**: el helper generalizado debe incluir la reserva de
  idempotencia desde el día uno.
- **185 antes de 186 y 189**: memoización/medición primero; gates y CI
  reutilizan sus números.
- **192 antes de 197 y 214**: los pins del cliente preceden su split y su
  codegen.
- **194 antes de 198**: migrar rutas a helpers antes de partir archivos.
- **180 antes de 213**: el cap/pre-gate condiciona el diseño del import CSV.
- **197 antes de 214** (split antes que codegen); **198 coordina con 211 y
  214** por los archivos prototype (quien aterrice primero gana, el otro
  reconcilia); **205 antes de 207** y coordinado con 208/209 en filas
  compartidas; **200-Step-5 coordina con 204-Step-3** (una sola historia
  Node/ports); **186 coordina con 196** (write-if-changed vs atomicidad).

### Orden de ejecución recomendado

170 → 171 → 172 → 173 → 180 → 182 → 174 → 175 → 176 → 177 → 178 → 181 →
183 → 184 → 185 → 186 → 187 → 188 → 191 → 192 → 193 → 194 → 195 → 196 →
197 → 189 → 190 → 198 → 199 → 200 → 201 → 202 → 203 → 204 → 205 → 209 →
207 → 208 → 206 → 210 → 211 → 212 → 213 → 214 (spikes/dirección al final).

### Correcciones del vetado (lo que el advisor rechazó o reencuadró)

- **TD-01 reencuadrado**: `runCatalogCommand` es específico del catálogo de
  productos; las rutas de categorías usan `CategoryRepository` con su propio
  guard de rev. El plan 194 generaliza el helper, no lo "adopta" a ciegas.
- **TD-05 corregido**: `atomicFileWriter` y `storefrontRepository` YA
  comparten `pruneFileBackups`; solo `AtomicWriter.pruneBackups` sigue
  separado. El plan 196 verifica antes de fusionar.
- **TD-13 reencuadrado**: el mismatch de layouts es `generate-images.mjs`
  (`{base}-{w}.{ext}`) vs gap-fill+resolver (`w{W}/images/...` sin sufijo);
  `image-pipeline.mjs` y gap-fill usan el MISMO layout. El plan 186 lo trata
  así.
- **PERF-02 matizado**: `VARIANT_EXISTS_CACHE` ya suaviza repeticiones
  intra-proceso; queda el costo first-touch + cross-page. Plan 185.
- **PERF-06 matizado**: el script de `BaseLayout` es módulo (deferred), no
  bloqueante; el costo es parse del bundle + prefetch. Plan 187.
- **PERF-11 matizado**: `pullOnce` ya batecha en un write (plan 092); quedan
  3 loads, stringify O(n) en enqueue y `find` por cambio. Plan 188.
- **TEST-02/DX-15 reencuadrado**: `VALIDATION_MATRIX` declara el split
  intencional. El plan 191 es decisión-con-dueño, no defecto.
- **SEC-08 matizado**: apex-como-target de primer nivel no verificado en el
  monitor; el plan 184 lo prueba antes de proponer rutas edge.
- **BaseLayout/START_HERE**: `build:fast` bendecido para código-only vs
  "único path soportado" — el plan 206 lo documenta como regla de decisión,
  no como defecto.
- Rechazados por diseño (no re-auditar sin evidencia nueva): aislamiento
  `structuredClone` por request (plan 105); lecturas admin sin credential
  (control plane loopback-local); copias SW raíz vs public (build las
  sincroniza); split TS6/TS7 (plan 113); Bootstrap/@popperjs congelados;
  alerta bench-catalog (0.393 ms, sin costo); traversal en estático Fastify
  (refutado empíricamente); majors Fastify/Vite/React/Zod/Vitest (todos al
  día); bajar `bodyLimit` global (rompería media — plan 180 pre-gatea);
  reescritura total del cliente tipado (spike 163 la rechazó); codegen para
  lockstep (KISS — plan 199 decide con censo); suites sharded al default
  (el aislamiento es el punto — plan 193 las gatea de otra forma); remover
  `tsx` sin veredicto ADOPT (plan 202 spikea primero); doctor como gate de
  CI (propuesto, no habilitado — plan 206).

### Alcance no auditado (Auditoría 11)

E2E vivo (requiere build), profiling con tráfico de producción (plan 190
documenta el método), `npm audit` en modo read-only (no ejecutado — va por
cuenta del checklist de PR), versiones upstream en vivo (astro 7.3.x, línea
Sass 3.0: tomadas de docs, no verificadas contra registry), bytes internos
de los `.tgz` vendoreados, `_archive/`, `docs/audit/`, cuerpos de
`.github/actions/*` (lectura parcial), salida construida `dist/` del admin.

---

## Plan 215 — polish UX del storefront (2026-09-15, fuera de auditoría)

Pedido del operador: looks, usabilidad e intuitividad en PC y móvil.
Dirección: balanced / warm store / barra de anclas sticky / detalle comprable.

| Plan                                            | Título                                      | Prioridad | Esfuerzo | Estado                                                                                                                                                                                                   |
| ----------------------------------------------- | ------------------------------------------- | --------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [215](archive/215-storefront-ux-polish/spec.md) | Looks, usabilidad e intuitividad (PC+móvil) | P2        | M        | DONE — 2026-09-15 (anclas sticky + hero compacto + tarjetas unificadas + detalle comprable + targets ≥44px; LH móvil 71/100/100/100, desktop a11y/BP/SEO 100; root 392/392, admin 741/741, e2e 47+2skip) |

Hallazgos laterales (preexistentes, cerrados en el plan): prune borraba
`icon-192/512.png` en cada build (fix + `test/postbuild-prune-manifest.test.js`);
quirk axe de fondo-blanco bajo el fold (fondo explícito en `.footer-content`).
Detalle y desvíos en `archive/215-storefront-ux-polish/todo.md`.

| Plan                                            | Título                                                  | Prioridad | Esfuerzo | Estado                                                                                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [216](archive/216-de-slop-professional/spec.md) | De-slop: tipografía real y sistema profesional          | P1        | M        | DONE — 2026-09-15 (Archivo self-hosted ×5 por fin enlazada; sin serifas; navbar plano; hero sin tarjeta; tiles precio-primero; LH móvil 71/100/100/100, desktop 100s; e2e 47+2skip con T12 re-pinned por edición operador rev 16) |
| [217](archive/217-whatsapp-comms/spec.md)       | Módulo privado de mensajes de WhatsApp (admin `/comms`) | P2        | M        | DONE — 2026-10-11 (ADR 0011; admin 780/780, e2e comms 8/8; handoff honesto vía wa.me/Web Share/portapapeles)                                                                                                                      |

---

## Auditoría 10 — 2026-08-17 (`/improve deep`, commit `ee20b0f6`)

Auditoría completa (8 categorías, 8 subagentes paralelos) sobre el árbol post-cierre
del plan 127. Hallazgos vetados contra fuente (cada plan cita el código leído por el
advisor, no el reporte del subagente). Todos los hallazgos net-positivos se convirtieron
en planes 128–168 (bugs/seguridad → tests → perf → tech-debt → deps → docs → dirección).
Regresión detectada: el reorder se rompió con el fix del 2026-08-13 ("default list excludes
archived", `db6f00ca`) — plan 128. El drift de docs es el batch más grande desde 112.

| Plan                                                                | Título                                                                 | Prioridad | Esfuerzo | Depende de | Estado                                                                                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------- | -------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------- |
| [128](archive/128-fix-reorder-with-archived-products.md)            | Reorder roto con productos archivados (regresión)                      | P1        | S        | —          | DONE — 2026-08-17 (`ca74544a`, worktree `advisor/128-fix-reorder-with-archived-products`; merged a main `9d9586eb`)          |
| [129](archive/129-fix-category-redo-snapshot.md)                    | Category redo re-aplica el snapshot pre-edición                        | P1        | S        | —          | DONE — 2026-08-17 (`cb8ef36b`, worktree `advisor/129-fix-category-redo-snapshot`; merged a main `9d9586eb`)                  |
| [130](archive/130-clear-publication-recovery-on-handled-failure.md) | Limpiar journal de publicación en fallo/cancelación                    | P1        | S        | —          | DONE — 2026-08-17 (`a0a1eecf`, worktree `advisor/130-clear-publication-recovery`; merged a main `9d9586eb`)                  |
| [131](archive/131-fix-backup-recovery-journal.md)                   | Backup recovery-protection lee el journal equivocado                   | P1        | S        | —          | DONE — 2026-08-17 (`a30fb860`, worktree `advisor/131-fix-backup-recovery-journal`; merged a main `9d9586eb`)                 |
| [132](archive/132-harden-dev-server-path-containment.md)            | dev-server: contención por segmentos + symlinks                        | P1        | S        | —          | DONE — 2026-08-17 (`7188d630`, worktree `advisor/132-harden-dev-server-path-containment`; merged a main `9d9586eb`)          |
| [133](archive/133-align-openapi-with-routes.md)                     | OpenAPI alineado con las rutas reales                                  | P2        | S        | —          | DONE — 2026-08-17 (`7c074805`, worktree `advisor/133-align-openapi-with-routes`; merge pendiente de decisión del maintainer) |
| [134](archive/134-enforce-category-in-use-guard-on-batch-delete.md) | Guard CATEGORY_IN_USE en batch delete (undo de create)                 | P1        | S-M      | —          | DONE — 2026-08-21 (`a5da7dc5`, direct on main; review approved)                                                              |
| [135](archive/135-complete-git-conflict-detection.md)               | Detección completa de conflictos git + ahead/behind                    | P2        | S        | —          | DONE — 2026-08-22 (`dbd800bb`, worktree `advisor/135-complete-git-conflict-detection`; merged a main `f16437b8`)             |
| [136](archive/136-admin-shutdown-and-sync-interval-hygiene.md)      | Shutdown: timers de jobs + catch del sync interval                     | P2        | S        | —          | DONE — 2026-08-22 (`0e49b86b`, worktree `advisor/136-admin-shutdown-and-sync-interval-hygiene`; merged a main `78d56f1d`)    |
| [137](archive/137-sw-cache-version-only-on-success.md)              | SW: version de cache solo en éxito de invalidación                     | P2        | S        | —          | DONE — 2026-08-22 (`94e711d4`, worktree `advisor/137-sw-cache-version-only-on-success`; merged a main `0095204c`)            |
| [138](archive/138-media-batch-discard-and-target-validation.md)     | Media: discard batch limpia outputs + targets raster                   | P2        | S-M      | —          | DONE — 2026-08-22 (`e8e1ec30`, worktree `advisor/138-media-batch-discard-and-target-validation`; merged a main `468041c4`)   |
| [139](archive/139-sync-surface-hardening.md)                        | Superficie sync: cap de SSE + config 0600 + gitignore                  | P2        | S        | —          | DONE — 2026-08-22 (`f337be45`, worktree `advisor/139-sync-surface-hardening`; merged a main `55273ad4`)                      |
| [140](archive/140-storefront-money-math-tests.md)                   | Tests unitarios del dinero (cart + order submit)                       | P1        | M        | —          | DONE — 2026-08-22 (`c606c2ee`, worktree `advisor/140-storefront-money-math-tests`; merged a main `c499ee9c`)                 |
| [141](archive/141-withfreshrev-409-retry-test.md)                   | Component-test del retry 409 (withFreshRev)                            | P1        | S        | —          | DONE — 2026-08-22 (`1bb9b295`, worktree `advisor/141-withfreshrev-409-retry-test`; merged a main `4cd19dd8`)                 |
| [142](archive/142-rescope-a11y-suites.md)                           | Re-scope de las suites a11y (source-string → honestas)                 | P2        | S        | —          | DONE — 2026-08-22 (`5088e53a`, worktree `advisor/142-rescope-a11y-suites`; merged a main `d0071afe`)                         |
| [143](archive/143-recovery-banner-test-coverage.md)                 | Cobertura RecoveryBanner + cart-recovery del storefront                | P2        | S        | —          | DONE — 2026-08-22 (`bb144b15`, worktree `advisor/143-recovery-banner-test-coverage`; merged a main `adb82ecc`)               |
| [144](archive/144-remove-timing-flakiness.md)                       | Eliminar flakiness de timing (thresholds + sleeps reales)              | P2        | S        | —          | DONE — 2026-08-23 (`06a52388`, worktree `advisor/144-remove-timing-flakiness`; merged a main `1bdac06a`)                     |
| [145](archive/145-dev-tool-reconciliation.md)                       | Reconciliar dev-tools: decisión stryker + changesets 3.0               | P2        | S-M      | 140        | DONE — 2026-08-27 (`ce1198aa`, direct on main; review approved)                                                              |
| [146](archive/146-sw-stale-while-revalidate.md)                     | SW stale-while-revalidate para assets estáticos                        | P2        | S-M      | 137        | DONE — 2026-08-23 (`f809adc6`, worktree `advisor/146-sw-stale-while-revalidate`; merged a main `d6224084`)                   |
| [147](archive/147-sync-queue-cache-and-prune.md)                    | Sync queue: cache de lecturas + prune de entradas terminales           | P2        | S-M      | —          | DONE — 2026-08-23 (`f17d6b62`, worktree `advisor/147-sync-queue-cache-and-prune`; rebased onto `3d6463f3` → `1b198b55`)      |
| [148](archive/148-media-inventory-cache.md)                         | Cache del inventario de media (mtime-keyed)                            | P2        | S        | —          | DONE — 2026-08-23 (`530fb79c`, worktree `advisor/148-media-inventory-cache`; merged a main `33b7cccb`)                       |
| [149](archive/149-storefront-interaction-perf.md)                   | Perf de interacción storefront (companion cache + reorder gating)      | P2        | S        | —          | DONE — 2026-08-25 (`c40b5b3c`, worktree `advisor/149-storefront-interaction-perf`; merged a main `e2a8ceee`)                 |
| [150](archive/150-memoize-admin-stable-data.md)                     | Memoizar datos estables del admin (OpenAPI, storefront)                | P2        | S        | —          | DONE — 2026-08-25 (`96ecccfc`, worktree `advisor/150-memoize-admin-stable-data`; merged a main `2c17b998`)                   |
| [151](archive/151-finish-client-unification.md)                     | Completar plan 115: 11 fetch sueltos → ContentManagerClient            | P2        | S        | —          | DONE — 2026-08-25 (`0f17db5d`, worktree `advisor/151-finish-client-unification`; merged a main `81462567`)                   |
| [152](archive/152-repository-base-class.md)                         | Base compartida de repositorios JSON + writer atómico multi-target     | P2        | M        | —          | DONE — 2026-08-25 (`8353acdb`, worktree `advisor/152-repository-base-class`; merged a main `35d316c4`)                       |
| [153](archive/153-consolidate-route-orchestration.md)               | Consolidar orquestación de rutas (helper catalog-command)              | P2        | M        | 128, 141   | DONE — 2026-08-26 (`f32a5d42`, worktree `advisor/153-consolidate-route-orchestration`; merged a main `36445239`)             |
| [154](archive/154-unify-validation-layers.md)                       | Unificar las 4 capas de validación en zod canónico                     | P3        | L        | —          | DONE — 2026-08-28 (`4518c063`, direct on main; review approved)                                                              |
| [155](archive/155-retire-src-js-zombie-surface.md)                  | Retirar src/js zombie (extraer funciones vivas primero)                | P2        | M        | 140        | DONE — 2026-08-27 (`20a92556`, direct on main; review approved)                                                              |
| [156](archive/156-image-pipeline-consolidation.md)                  | Consolidar pipeline de imágenes + portar renderer OG a Node            | P3        | L        | —          | DONE — 2026-08-28 (`113c8edb`, direct on main; review approved)                                                              |
| [157](archive/157-remove-vestigial-surfaces.md)                     | Remover superficies vestigiales (cypress, panel, config Python muerta) | P2        | S        | —          | DONE — 2026-08-26 (`11303f47`, direct on main; review approved)                                                              |
| [158](archive/158-split-changes-routes.md)                          | Split de changes.ts (1.076 líneas) en 3 módulos                        | P3        | M        | —          | DONE — 2026-08-26 (`a9e97ffa`, direct on main; review approved)                                                              |
| [159](archive/159-remove-inert-overrides.md)                        | Quitar overrides inertes de astro-poc                                  | P3        | S        | —          | DONE — 2026-08-26 (`99f164ed`, direct on main; review approved)                                                              |
| [160](archive/160-vendored-anymatch-drift-guard.md)                 | Guard de drift dir↔tgz del anymatch vendoreado                         | P3        | M        | —          | DONE — 2026-08-26 (`9106267d`, direct on main; review approved)                                                              |
| [161](archive/161-fix-docs-config-drift.md)                         | Batch de drift docs/config (9 ítems DX + DEP-04)                       | P2        | S-M      | —          | DONE — 2026-08-26 (`fd1fcde6`, direct on main; review approved)                                                              |
| [162](archive/162-scheduled-publication-ui.md)                      | UI de publicación programada (terminar F3.1)                           | P3        | M        | 133        | DONE — 2026-08-27 (`eca18d85`, direct on main; review approved)                                                              |
| [163](archive/163-generated-typed-client-spike.md)                  | Spike: cliente tipado generado del OpenAPI/zod                         | P3        | M        | 133        | DONE — 2026-08-27 (`44153e15`, direct on main; review approved)                                                              |
| [164](archive/164-build-preview-job-spike.md)                       | Spike: job "build + preview" dentro del admin                          | P3        | M        | —          | DONE — 2026-08-28 (`f0daf4f1`, direct on main; review approved)                                                              |
| [165](archive/165-rescope-parity-gate.md)                           | Re-scope del gate de parity Python → regresión de round-trip           | P2        | S        | —          | DONE — 2026-08-27 (`0431654f`, direct on main; review approved)                                                              |
| [166](archive/166-whatsapp-notify-on-out-of-stock.md)               | WhatsApp "Avísame cuando vuelva" en tarjetas AGOTADO                   | P3        | S        | —          | DONE — 2026-08-27 (`ca21c4a6`, direct on main; review approved)                                                              |
| [167](archive/167-resolve-observability-dead-end.md)                | Resolve observability dead end (ADR 0010 go/no-go)                     | P3        | M        | —          | DONE — 2026-08-28 (`283539e0`, direct on main; review approved)                                                              |
| [168](archive/168-dependabot-auto-merge-patch-only.md)              | Auto-merge Dependabot patch PRs only when CI is green                  | P2        | S        | —          | DONE — 2026-08-23 (`87e3115c`, worktree `advisor/168-dependabot-auto-merge-patch-only`; merged a main `f46d5c00`)            |
| [169](archive/169-products-page-size-selector.md)                   | Selector de tamaño de página (50 / 100 / Todos)                        | P3        | S        | —          | DONE — 2026-08-31 (`e8eeff62`, advisor/169-products-page-size-selector; review approved)                                     |

### Dependencias (Auditoría 10)

- **140 antes de 145 y 155**: stryker y el retiro de `src/js` necesitan la cobertura de dinero en los módulos vivos.
- **128 y 141 antes de 153**: el fix de reorder y el test del retry 409 pinean el contrato que 153 consolida.
- **137 antes de 146**: el SWR solo es seguro con el versionado de cache fiable.
- **133 antes de 162 y 163**: las shape-assertions del OpenAPI habilitan el cliente/UI.
- Dos planes no editan el mismo archivo en paralelo (regla de la casa): 149 y 140 tocan `storefront.js`-side pero en archivos distintos; 155 y 140 también (155 depende de 140 por orden).

### Orden de ejecución recomendado

128 → 129 → 130 → 131 → 132 → 134 → 140 → 141 → 133 → 135 → 136 → 137 → 146 → 138 → 139 → 168 → 142 → 143 → 144 → 147 → 148 → 149 → 150 → 151 → 152 → 153 → 157 → 158 → 159 → 160 → 161 → 145 → 165 → 155 → 162 → 166 → 163 → 164 → 167 → 154 → 156 (los L al final).

### Considerados y rechazados (Auditoría 10)

- **Autenticar las lecturas del admin (SEC-03, parte)**: rechazado — la clasificación read de los GETs es por diseño (control plane loopback-local); gatear las lecturas rompería el UI sin un cambio cliente equivalente. Sí se aceptó el cap de conexiones SSE + perms del config (plan 139).
- **structuredClone del catálogo por request (PERF-07)**: rechazado — es la garantía de aislamiento por request del plan 105; no se cachea.
- **Path traversal en el servidor estático del admin (app.ts)**: refutado empíricamente en Auditoría 7; no re-reportado. El dev-server (`scripts/dev-server.mjs`) SÍ es un caso real → plan 132.
- **`service-worker.js` raíz vs `astro-poc/public`**: no es finding — sync-data.mjs lo copia en build; byte-idénticos.
- **`test/e2e-astro` vs admin e2e**: no son duplicados (storefront UX vs admin API/UI).
- **TS 6 vs 7 (root vs admin)**: decisión documentada del plan 113, aún vigente (peers de typescript-eslint/@astrojs/check bloquean TS 7 en root).
- **Bootstrap/@popperjs**: mantenimiento congelado por diseño.
- **`.coverage`/`coverage/`, `.mypy_cache`/`.ruff_cache`/`.pytest_cache`**: no commiteados, gitignored; los artefactos Python reaparecen porque `tools/category_og` corre en preflight → plan 156 los elimina de raíz.
- **`reports/bench-catalog-snapshot.json`**: 0.393 ms para 184 productos — sin problema de costo; idea de alerta de drift descartada.

### Alcance no auditado (Auditoría 10)

E2E completo (requiere build), comportamiento en vivo del sitio, internals de `tools/category_og/*.py` (solo la interfaz de spawn), cuerpos de `.github/actions/*` composites, `_archive/` (intencional). Los hallazgos LOW-confidence sin plan ("investigar") no se reportaron.

---

## Auditoría 9 — 2026-08-12 (`/improve deep`, commit `ccb921f`)

Auditoría completa (8 categorías, subagentes paralelos) sobre el árbol post
release v1.5.0. Todos los hallazgos con evidencia verificada; los net-positivos
se convirtieron en planes 098+. Orden de ejecución recomendado por
dependencias: bugs primero (098–105), tests (106–109), retiro de superficie
(110–111), luego el batch 2 (112+).

| Plan                                                                   | Título                                              | Prioridad | Esfuerzo | Depends on | Estado          |
| ---------------------------------------------------------------------- | --------------------------------------------------- | --------- | -------- | ---------- | --------------- |
| [098](archive/098-fix-cart-subtotal-discount-fast-path.md)             | Subtotal del carrito ignora descuento (fast path)   | P1        | S        | —          | DONE 2026-08-12 |
| [099](archive/099-fix-undo-redo-stack-semantics.md)                    | Undo/redo corrompen las pilas al fallar             | P1        | M        | —          | DONE 2026-08-12 |
| [100](archive/100-harden-media-relocation-paths.md)                    | Path traversal vía `category` en mediaRelocation    | P1        | S        | —          | DONE 2026-08-12 |
| [101](archive/101-fix-reorder-gating-under-discount-filters.md)        | Reorder habilitado con filtros → 409 garantizado    | P1        | S        | —          | DONE 2026-08-12 |
| [102](archive/102-fix-bulk-apply-noop-revs.md)                         | bulkApply cuenta no-ops como modificados            | P2        | S        | —          | DONE 2026-08-12 |
| [103](archive/103-harden-media-intent-runner.md)                       | Intent runner sin catch → estado atascado           | P2        | S        | —          | DONE 2026-08-12 |
| [104](archive/104-storefront-routes-error-classification.md)           | PUT storefront convierte 500 en 400                 | P2        | S        | —          | DONE 2026-08-12 |
| [105](archive/105-isolate-catalog-snapshots-per-request.md)            | Catálogo mutable compartido → falsos 409            | P1        | M        | —          | DONE 2026-08-12 |
| [106](archive/106-test-category-og-lifecycle.md)                       | Cero tests en categoryOgLifecycle                   | P1        | M        | —          | DONE 2026-08-12 |
| [107](archive/107-storefront-cart-e2e-hardening.md)                    | E2E: dismiss del offcanvas + subtotal con descuento | P1        | S        | 098        | DONE 2026-08-12 |
| [108](archive/108-port-durability-fault-injection-to-atomic-writer.md) | Portar fault-injection a AtomicWriter               | P2        | M        | —          | DONE 2026-08-12 |
| [109](archive/109-fix-scope-spec-order-dependence.md)                  | scope.spec orden-dependiente (fixture compartido)   | P2        | S        | —          | DONE 2026-08-12 |
| [110](archive/110-retire-dead-e2e-surface.md)                          | Scripts e2e muertos + 8 specs legacy                | P1        | S        | —          | DONE 2026-08-12 |
| [111](archive/111-retire-legacy-sync-server-and-python-surface.md)     | Retirar sync API legacy + superficie Python         | P1        | S        | 108        | DONE 2026-08-12 |

Batch 2 — perf/deps/DX/seguridad (112–126):

| Plan                                                          | Título                                                     | Prioridad | Esfuerzo | Depends on | Estado          |
| ------------------------------------------------------------- | ---------------------------------------------------------- | --------- | -------- | ---------- | --------------- |
| [112](archive/112-fix-claude-md-drift.md)                     | CLAUDE.md stale (run-all.js, Astro 6)                      | P1        | S        | —          | DONE 2026-08-12 |
| [113](archive/113-dependency-hygiene.md)                      | Deps muertas + playwright skew + decisión TS 7             | P2        | S        | —          | DONE 2026-08-12 |
| [114](archive/114-split-catalog-routes-module.md)             | Split de catalog.ts (1028 líneas)                          | P2        | M        | —          | DONE 2026-08-12 |
| [115](archive/115-unify-admin-data-fetching.md)               | Unificar fetch en ContentManagerClient                     | P2        | M        | —          | DONE 2026-08-12 |
| [116](archive/116-extract-storefront-cart-module.md)          | Extraer módulo de carrito de storefront.js                 | P3        | L        | —          | DONE 2026-08-12 |
| [117](archive/117-complete-storefront-storage-abstraction.md) | Storage: favorites + shared-cart feedback                  | P3        | S        | —          | DONE 2026-08-12 |
| [118](archive/118-bootstrap-deep-imports.md)                  | Deep imports de Bootstrap (quitar monolith)                | P2        | M        | —          | DONE 2026-08-12 |
| [119](archive/119-image-payload-optimization.md)              | Imágenes: LCP-only priority + variant faltante + huérfanos | P2        | M        | —          | DONE 2026-08-12 |
| [120](archive/120-catalog-view-keys-and-companion-map.md)     | Precomputar sort keys + mapa companion                     | P3        | S        | —          | DONE 2026-08-12 |
| [121](archive/121-batch-undo-endpoint.md)                     | Endpoint de batch-undo (1 write por undo)                  | P3        | M        | 099        | DONE 2026-08-12 |
| [122](archive/122-eslint-shared-base.md)                      | Base ESLint compartida (triplicación)                      | P3        | M        | —          | DONE 2026-08-12 |
| [123](archive/123-playwright-shared-base.md)                  | Base Playwright compartida (6 configs)                     | P3        | M        | —          | DONE 2026-08-12 |
| [124](archive/124-admin-dev-watch-mode.md)                    | Watch mode para admin dev (server + HMR)                   | P3        | M        | —          | DONE 2026-08-12 |
| [125](archive/125-admin-security-hardening.md)                | IDs criptográficos + credential en archivo 0600            | P2        | S        | —          | DONE 2026-08-12 |
| [126](archive/126-assert-destructive-confirm-dialogs.md)      | Asertar dialogs destructivos en e2e                        | P3        | S        | —          | DONE 2026-08-12 |

Orden de ejecución recomendado: 098 → 100 → 101 → 107 → 099 → 121 → 102 →
103 → 104 → 105 → 106 → 108 → 111 → 109 → 110 → 112 → 113 → 114 → 115 →
117 → 118 → 119 → 120 → 122 → 123 → 124 → 125 → 126 → 116 (el L al final).

---

## Auditoría 9 cerrada — Plan 127 (master roadmap del Content Manager)

| Plan                                                   | Título                                                                                         | Prioridad | Esfuerzo | Depende de           | Estado                         |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------- | -------- | -------------------- | ------------------------------ |
| [127](archive/127-content-manager-improvement/spec.md) | Roadmap de mejora del Content Manager TS (3 fases: fundaciones → dominio/contrato → operación) | P1        | L        | Auditoría 9 completa | DONE — 2026-08-13 (`ee20b0f6`) |

Espec en `plans/archive/127-content-manager-improvement/spec.md`; sub-tareas
verificables en `plans/archive/127-content-manager-improvement/todo.md`
(50 ítems, F1.1…F3.6, todos verificados). Cada ítem (F1.1…F3.6) se ejecuta
como plan de trabajo propio con su commit y rollback. Métricas objetivo en la
sección 6 del spec.

---

## Reconciliación final — 2026-08-12

La cola de planes TODO quedó vacía. Tabla de reconciliación histórica
(2026-08-10) sustituida: los planes 030/031/038 (Auditoría 3) se ejecutaron
el 2026-08-12 (durabilidad del ProductStore, retiro de Partytown/Bootstrap
barrel, spike de funnel → ADR 0010) y los planes 056–085 (Auditorías 6 y 7)
cerraron con sus evidencias en las tablas de cola. 040–047 y 049 quedaron
SUPERSEDED con el retiro de Python (069).

Pendientes documentados (ítems diferidos de planes cerrados):

| Ítem                                          | Origen | Estado                                             |
| --------------------------------------------- | ------ | -------------------------------------------------- |
| Search/filtro/expand de categorías            | 096    | DONE 2026-08-12 (ui en CategoriesPage + scope e2e) |
| OG lifecycle automático en CRUD de categorías | 096    | DONE 2026-08-12 (`categoryOgLifecycle.ts`)         |
| Media relocation al cambiar categoría         | 097    | DONE 2026-08-12 (`mediaRelocation.ts`)             |

Cierre de diferidos: `ff277fe` (gates: vitest 506/506, e2e 19/19, scope e2e
16/16 ×3, lint, certify). Rollback: `git revert ff277fe`.

---

## Cola vigente — Auditoría 7: integridad de escritura, evidencia y compromiso del árbol

Generada por `/improve deep` el 2026-08-03 contra `30dbab7` (working tree con
todo el trabajo de la migración sin commitear). Esta auditoría encontró que la
migración se documenta como completa mientras `admin/content-manager/` (la app
"canónica"), los planes 026–069, CUTOVER.md y ADR 0008 están 100 % untracked:
un clone limpio no puede hacer `npm ci` y el job `test-ts` de `admin.yml`
apunta a un directorio inexistente en el checkout. Todos los hallazgos de
Auditoría 6 (F01–F21) siguen TODO; esta cola agrega la integridad de la
frontera de escritura y la verificación del estado real sobre esa base.

### Orden de ejecución y estado

<!-- markdownlint-disable MD060 -->

| Plan                                                           | Título                                                          | Priority | Effort | Depends on | Status                                                                                                                                                                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------- | -------- | ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [070](archive/070-commit-canonical-content-manager.md)         | Commit del Content Manager canónico y del registro de migración | P0       | M      | —          | DONE — `27d6c0e` (2026-08-03)                                                                                                                                                                                 |
| [071](archive/071-enforce-write-boundary.md)                   | Frontera de escritura: clasificación de rutas, bootstrap y Host | P0       | M      | 070        | DONE — `ad7b303` (2026-08-03)                                                                                                                                                                                 |
| [072](archive/072-make-publication-commit-scoped.md)           | Publicación commit scoped a ownedPaths + no-unrelated-staged    | P1       | M      | 070, 071   | DONE — 2026-08-10                                                                                                                                                                                             |
| [073](archive/073-fix-lossless-import-apply.md)                | Import aplica productos nuevos y reporta conteos reales         | P1       | M      | 070        | DONE — `df0d74c`, `62c8e2b`, `653b84f` (2026-08-09)                                                                                                                                                           |
| [074](archive/074-enforce-discount-invariant-schemas.md)       | Invariante discount ≤ price en todos los write boundaries       | P1       | S–M    | 070        | DONE — `7f545f7`, `4a16c6d`, `2a0d926` (2026-08-09)                                                                                                                                                           |
| [075](archive/075-fail-closed-build-contract-tests.md)         | Tests de contrato de build fail-closed                          | P1       | S      | —          | DONE — `316924a` (2026-08-03)                                                                                                                                                                                 |
| [076](archive/076-fix-backup-id-collision.md)                  | IDs de backup únicos (flake de CI + pérdida de datos)           | P1       | S      | 070        | DONE — (2026-08-08)                                                                                                                                                                                           |
| [077](archive/077-fix-bulk-undo-snapshot.md)                   | Undo bulk con snapshot de valores previos siempre               | P1       | S      | 070        | DONE — (2026-08-08)                                                                                                                                                                                           |
| [078](archive/078-close-atomic-writer-recovery-gap.md)         | Restore-on-failure del AtomicWriter + journal conectado         | P1       | M      | 070        | DONE — `180b023`..`eb85e13` (2026-08-09)                                                                                                                                                                      |
| [079](archive/079-align-cutover-docs-with-evidence.md)         | Docs de cutover/onboarding alineadas con la evidencia           | P1       | S–M    | 070        | DONE — `68850f1` (2026-08-03)                                                                                                                                                                                 |
| [080](archive/080-harden-category-concurrency-and-id-paths.md) | Concurrencia optimista de categorías + IDs contenidos           | P2       | M      | 070, 071   | DONE — 2026-08-10                                                                                                                                                                                             |
| [081](archive/081-fix-empty-bundles-persistence.md)            | Persistir bundles vacíos (stale storefront-bundles.json)        | P2       | S      | 070        | DONE — `158c327` (2026-08-03)                                                                                                                                                                                 |
| [082](archive/082-resolve-admin-ci-and-dep-audits.md)          | CI admin alineada al retiro + npm audit HIGHs                   | P1       | M      | 070, 076   | DONE — `be11b20c` (2026-08-11): `test-web` y `admin/web` retirados (copia en `_archive/admin-web/`), `npm audit --omit=dev` en `test-ts`; audit 0 vulns, parity 0 diffs                                       |
| [083](archive/083-characterize-category-mutation-boundary.md)  | Tests de caracterización categorías + ensureDiscountToggle real | P2       | M      | 070, 080   | DONE — `1952d92`, `8d150f0`, `5f23b3a` (2026-08-11): contract `categoryService` 0 → 94.8 % statements, rutas create/edit/delete-in-use/nav-groups/401/405, `ensureDiscountToggle` real vía `bindFilterEvents` |
| [084](archive/084-unify-monorepo-validation-and-lint.md)       | validate/typecheck del monorepo + lint de .tsx                  | P2       | S      | 070        | DONE — `5552137` (2026-08-03)                                                                                                                                                                                 |
| [085](archive/085-add-parking-degraded-mode.md)                | Modo degradado de parking con datos externos caídos             | P2       | S      | —          | DONE — `d49dbf2` (2026-08-03)                                                                                                                                                                                 |

<!-- markdownlint-enable MD060 -->

### Dependency graph

```text
070 commit del árbol (desbloquea todo lo demás)
 ├─► 071 frontera de escritura ──► 072 publication scoped
 ├─► 073 import lossless
 ├─► 074 invariante discount
 ├─► 076 backup IDs ──► 082 CI admin + audit
 ├─► 077 undo bulk
 ├─► 078 atomic writer
 ├─► 079 docs vs evidencia
 ├─► 080 categorías ──► 083 caracterización
 ├─► 081 bundles vacíos
 └─► 084 validación monorepo
075 y 085 son independientes (storefront/root tests)
```

### Secuencia de ejecución óptima (Auditoría 7)

Ruta crítica: **070 → 071 → {072, 080}** y **070 → 076 → 082**. Todo lo demás
cuelga de 070. Regla de archivos: dos planes que editan el mismo archivo NO
corren en paralelo. Conflictos conocidos: 071 y 076 (backup.ts), 071 y 078
(app.ts), 080 y 076 (backup.ts).

```text
WAVE 0  FUNDACIÓN (bloquea todo)
  070 commit del árbol canónico + registro de migración

WAVE 1  SEGURIDAD + INDEPENDIENTES (en paralelo, 1 ejecutor por plan)
  071 frontera de escritura          ← ruta crítica
  ├─ en paralelo (sin tocar sus archivos):
  │   075 tests fail-closed (root test/)
  │   079 docs vs evidencia (docs/)
  │   081 bundles vacíos (storefrontRepository.ts)
  │   084 validación monorepo + lint (package.json, eslint)
  │   085 parking degradado (astro-poc/src)
  └─ NO en paralelo con 071: 076, 078, 080 (editan backup.ts / app.ts)

WAVE 2  INTEGRIDAD DE DATOS (después de 070; 078/080 después de 071)
  073 import lossless (changes.ts, ImportPage.tsx)
  074 invariante discount (productService, schemas)
  076 backup IDs únicos (backup.ts — tras 071)
  077 undo bulk (ProductsPage.tsx)
  078 atomic writer + journal (tras 071)

WAVE 3  PUBLICACIÓN + CONCURRENCIA + CI
  072 publication scoped (tras 071)
  080 concurrencia de categorías + IDs (tras 071)
  082 CI admin + audit (tras 076; 070 ya está)

WAVE 4  VERIFICACIÓN
  083 caracterización categorías (tras 080)

COMPLETO DE COLA: filas 070–085 en DONE. Luego ejecutar lo que conservan
los planes viejos reconciliados (057 Step 4, 058/059/060 restantes) y
reanudar la cola 056–069 hacia el gate terminal 069 (retiro de Python).
```

Justificación del orden: seguridad antes que integridad de datos (071 antes de
que los arreglos de datos tengan una frontera autenticada que los proteja);
integridad antes que CI (082 incorpora la cobertura flaky que arregla 076);
caracterización de categorías al final porque 080 cambia los contratos que
083 debe pinear. 075 y 085 son aislables y desbloquean valor inmediato
sin depender de la migración.

### Reconciliación con colas previas (obligatoria antes de ejecutar)

Los planes 070–085 ejecutan **partes** de planes TODO de la Auditoría 6. Antes de
ejecutar cualquier plan viejo o nuevo, leer esta tabla: el executor NO debe
reimplementar lo que ya cubre un plan nuevo, ni el plan nuevo ignorar lo que el
viejo aún exige.

| Plan viejo (TODO)                       | Alcance ejecutado por                                                                   | Queda pendiente en el plan viejo                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 057 (P0, write boundary)                | **071** (Steps 1–3: clasificación de rutas, credential, modos)                          | Step 4 (sync secrets fuera del repo) y el test de proceso-spawned de Step 3                                 |
| 058 (P0, publication/paths fail-closed) | **072** (commit scoped) + **080** (IDs contenidos en change-sets/conflicts/backup)      | Recovery journal de publicación y el helper de contención compartido                                        |
| 059 (P1, invariantes de catálogo)       | **074** (discount ≤ price) + **077** (bulk undo) + **080** (concurrencia de categorías) | Idempotencia/replay (F18), reorder (F08), metadata de revisión (F09), identidad/borrado de categorías (F11) |
| 060 (P1, import/export lossless)        | **073** (flujo actual de import arreglado)                                              | Schemas tipados, CSV, parity Python, export lossless                                                        |
| 067 (P2, backups)                       | **076** (IDs únicos)                                                                    | Retención/pruning, listing no bloqueante                                                                    |
| 068 (P2, deps)                          | **082** (audit gate en test-ts)                                                         | Contrato de lockfile/determinismo de `npm ci`                                                               |
| 056, 061–066, 069                       | —                                                                                       | Sin solape directo; siguen TODO como estaban                                                                |

Regla de precedencia: los planes nuevos NO dependen de los viejos (excepto el
orden interno 070→085); si un plan viejo y uno nuevo tocan el mismo archivo,
el nuevo se ejecuta primero y el viejo se actualiza en el mismo cambio (sus
"Current state" ya citan la versión nueva del código).

### Finding coverage matrix (Auditoría 7)

| Finding (resumido)                                                           | Plan |
| ---------------------------------------------------------------------------- | ---- |
| F1 árbol canónico sin commitear / CI roto al merge                           | 070  |
| F2 frontera de escritura no funcional (policy stale + bootstrap leak + Host) | 071  |
| F3 publication commitea archivos ajenos                                      | 072  |
| F4 import no aplica productos nuevos                                         | 073  |
| F5 invariante discount > price eludible + schemas contradictorios            | 074  |
| F6 `npm test` verde con contratos de build sin ejecutar                      | 075  |
| F7 backup IDs colisionan por milisegundo                                     | 076  |
| F8 undo bulk restaura valores equivocados                                    | 077  |
| F9 hueco del atomic writer + journal muerto                                  | 078  |
| F10 CUTOVER/docs contradicen la evidencia                                    | 079  |
| F11 categorías sin guardas de concurrencia + IDs en paths                    | 080  |
| F12 storefront-bundles.json stale al vaciar                                  | 081  |
| F13 Streamlit retirado pero CI lo testea + npm audit 5 HIGH                  | 082  |
| F14 categorías 0 % cobertura + copy-test del toggle                          | 083  |
| F15 sin validación única de monorepo + .tsx sin lint                         | 084  |
| F16 parking hard-fail con dependencias externas                              | 085  |

### Alcance auditado y rechazado (Auditoría 7)

- Auditado: `admin/content-manager/` completo (63 src / 40 test), deltas
  Python sin commitear, storefront Astro, tools, CI, docs, dependencias.
- No auditado: E2E completo (requiere build), verificación en vivo de
  feriados.cl (404), internals de `admin/web/` (retirado) y `_archive/`.
- Rechazado: path traversal en el servidor estático (`app.ts:213-244`) —
  **refutado empíricamente**: 7 variantes (`..`, `%2e%2e`, `%2f`, dobles)
  contra servidor en vivo devuelven el SPA fallback; el router de Fastify
  normaliza. Queda como nota de hardening, no como finding.
- Rechazado: "sync-category-catalog.js tiene 8 try blocks" — mal atribuido
  (43 líneas, sin try); el patrón real de fallo silencioso es
  `sync-category-og-overrides.mjs` (exit 0 con overrides faltantes).
- Rechazado: "src/data/products.json es stale" (ADR 0008) — falso hoy:
  byte-idéntico al canónico (140 974 B), se copia en el build.
- Rechazado: @popperjs/core sin releases — peer de Bootstrap,
  mantenimiento-frozen por diseño.

---

## Directiva cumplida — Migración paralela del Content Manager

| Plan                                                            | Título                                         | Priority | Effort | Depends on | Status                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------- | -------- | ------ | ---------- | ------------------------------------------------------------------------ |
| [055](archive/055-build-parallel-typescript-content-manager.md) | TypeScript 7 + Fastify + React Content Manager | P1       | XL     | 036, 039   | CUMPLIDA — roadmap de ejecución 056–069 DONE; Python retirado (plan 069) |

El plan 055 autorizó la aplicación paralela y reemplazó como destino los planes
050–052 y 054 orientados a Tkinter. Sus requisitos de seguridad y workflow se
conservaron como criterios de aceptación TypeScript, junto con los findings
040–047 y la migración de identidad 053. El cutover se completó (plan 069,
certificación 30/30) y Python/Tkinter se retiró de forma reversible
(tag `v1.x-python-final`). El roadmap vigente del Content Manager es el
plan 127 (master roadmap, 3 fases). Progreso fase a fase en
`plans/archive/055-progress.md`.

---

## Cola vigente — Auditoría 6: certificación y paridad final del Content Manager TS

Generada por `/improve deep` el 2026-07-16 contra `30dbab7`. Esta cola reconcilia
la implementación real de `admin/content-manager/` con el objetivo de retirar
Python únicamente después de migrar todas sus capacidades. Los planes agrupan
los 21 findings auditados en incrementos arquitectónicos coherentes; ningún
finding quedó descartado.

### Decisiones de arquitectura

1. **Sync remoto se implementa, no se elimina.** El requisito del maintainer es
   migrar toda la funcionalidad Python; por eso el plan 064 porta cola, push/pull,
   retries y conflictos con credenciales fuera del repositorio.
2. **Media es un workbench transaccional.** El plan 063 reemplaza uploads directos
   y endpoints no-op por intents/jobs durables, staging, preview, generación,
   apply/rollback y recuperación.
3. **Change sets son el núcleo de mutación.** El plan 062 convierte drafts,
   history, undo/redo, backups y recovery en un control center, en vez de mantener
   rutas que escriben archivos canónicos por caminos independientes.
4. **Interchange y storefront son superficies tipadas.** Los planes 060 y 066
   eliminan JSON manual como workflow primario y migran import/export, pickers,
   bundles y featured content con preview y referencia validada.
5. **Python no se retira por fecha.** El plan 069 exige evidencia ejecutable,
   shadow runs, rollback drills y aceptación explícita antes del commit aislado
   de retiro.

### Orden de ejecución y estado

| Plan                                                          | Título                                           | Priority | Effort | Depends on         | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------ | -------- | ------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [056](archive/056-make-certification-executable.md)           | Certificación ejecutable y CI real               | P0       | L      | —                  | DONE — evidence-based (`test_command` + evidence paths), E2E con servidor propio, job `test-ts` en CI con `--ci` (2026-08-10)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| [057](archive/057-enforce-local-control-plane-security.md)    | Boundary local autenticado y write mode único    | P0       | L      | 056                | DONE — `8aae54a` (2026-08-11): test de proceso-spawned de `start.ts` (boot operator, credential env, 401/200)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| [058](archive/058-harden-publication-and-repository-paths.md) | Publication/path containment fail-closed         | P0       | M      | 057                | DONE — `no-unrelated-staged` enforced, `git add --`, `isSafeId` en change-sets/conflicts, recovery journal (slices de 072/080 + journal de publicación)                                                                                                                                                                                                                                                                                                                                                                                                         |
| [059](archive/059-restore-catalog-mutation-invariants.md)     | Invariantes de catálogo, revision e idempotencia | P1       | L      | 056, 057           | DONE — `8aae54a` (2026-08-11): todas las ediciones directas (discount/stock/category/imagen/avif/archive) avanzan `rev` + `field_last_modified`, igual que name/price                                                                                                                                                                                                                                                                                                                                                                                           |
| [060](archive/060-build-lossless-import-export.md)            | Import/export lossless ligado a preview          | P1       | L      | 056, 057, 059      | DONE — `32cfcf3`, `4931bfe`, `12b871d` (2026-08-11): preview durable (sha256 + base_rev + `data/import-previews/`), apply ligado a preview_id (404/409/422), modos new/update/mixed/no-op/keep-local, client tipado, `/export.csv` parity Python + filtros, UX de archivo con aprobación e informe de errores, e2e aislado (temp repo :3101)                                                                                                                                                                                                                    |
| [061](archive/061-complete-operator-workflows.md)             | Paridad de workflows diarios del operador        | P2       | L      | 056, 057, 059, 060 | DONE — `687f345`, `754f79e`, `4c94a98`, `d87d02c` (2026-08-11): filtros min/max en URL+API, create full-field + duplicate (identidad fresca), Git pull seguro (`pull --rebase` fijo, 409 dirty/conflicted, job runner, tests temp-repo), diagnósticos con remedio + redacción, preferencias/ayuda/shortcuts (e2e operator)                                                                                                                                                                                                                                      |
| [062](archive/062-enforce-change-sets-history-recovery.md)    | Change sets, history, undo y recovery durables   | P1       | L      | 057, 058, 059, 060 | DONE — `51530e2`, `34f7345` (2026-08-11): transiciones enforced (PATCH 409/400), ops con before/after+revisiones (migración-safe), apply engine con guards de revisión y 1 escritura, undo/redo durables (inverso exacto, redo en revisiones post-undo, create→archive/restore), history append-only con evidencia, control center UI (drafts/backups/restore/undo-redo) + e2e aislado. Nota: las mutaciones unitarias conservan el fast path directo guardado (excepción explícita del plan); import/preview, publications y change sets sí pasan por revisión |
| [063](archive/063-build-transactional-media-workbench.md)     | Workbench transaccional de media/assets          | P1       | L      | 057, 058, 062      | DONE — `9a12cf9`, `fb75f8b` (2026-08-11): intents durables (`data/media-intents`), upload con sniffing de magic bytes + límites + staging (`data/.media-staging`, gitignored; nunca canónico), jobs allowlisted (avif/variant con sharp, OG vía herramienta canónica con args fijos), apply atómico con rollback de archivos, discard solo staging, UI workbench + e2e aislado. Nota: OG requiere python3 en la máquina del operador; fallback no-AVIF no portado (parity Python restante)                                                                      |
| [064](archive/064-port-durable-remote-sync.md)                | Sync remoto durable y autenticado                | P1       | L      | 057, 059, 062      | DONE — `8681cb0` (2026-08-11): transporte real (fetch acotado, redirects rechazados, Bearer solo de SYNC_API_TOKEN, redacción), cola durable (tmp+rename, idempotente, backoff exponencial máx 15 min), push con 409/412 → conflictos durables con evidencia exacta, pull con cursor = rev del catálogo (avanza solo con write OK), reconfig en runtime sin restart, pause/resume, status con cola/últimos resultados sin exponer token; fake-server tests (200/409/401/429/5xx/restart/cursor)                                                                 |
| [065](archive/065-converge-canonical-content-contracts.md)    | Contrato canónico Python/TS/Astro                | P1       | L      | 056, 059           | DONE — `admin:parity` cero diferencias, schemas read/write, goldens en `plans/fixtures/055`, ADR 0009 (2026-08-10)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| [066](archive/066-build-safe-storefront-curation.md)          | Curación estructurada y segura del storefront    | P1       | L      | 057, 062, 065      | DONE — `45d2651` (2026-08-11): invariantes estrictos en todos los write boundaries (campos no vacíos, ids/refs únicos, refs a productos reales no archivados), write transaccional experiencia+proyección (rollback de AMBOS ante fallo, test de inyección), BundlesPage estructurada (form tipado, picker con búsqueda, duplicate/reorder, destacados + categorías), preservación exacta de subtrees ajenos; e2e aislado (:3104)                                                                                                                               |
| [067](archive/067-bound-backups-and-event-loop-work.md)       | Retención acotada y listing no bloqueante        | P2       | M      | 057, 062           | DONE — `15dd7ac` (2026-08-11): política por clase (auto 10 / manual 20 / pre-restore 5) protegiendo el más reciente y referenciados por recovery; BackupManager con creación verificada (hash), pruning post-éxito con warnings visibles, listing paginado index-driven (sin stat por archivo, fixture de 2000 entradas), prune preview/confirmación (protegidos → 409), reconciliación explícita; writers de categorías/storefront con retención acotada; UI con clase/protección/warnings                                                                     |
| [068](archive/068-reconcile-content-manager-dependencies.md)  | Contrato limpio de dependencias/lockfile         | P2       | S      | 056                | DONE — `8aae54a` (2026-08-11): `@playwright/test` 1.62.1 alineado en el lock del workspace                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| [069](archive/069-complete-cutover-and-retire-python.md)      | Cutover comprobado y retiro reversible de Python | P1       | L      | 056–068            | DONE — 2026-08-11 (branch `migration/069-content-manager-cutover`): certificación 30/30 READY con aceptación firmada, clean-clone ×2 sin diferencias, drills 8/8; Steps 1–5; Step 6 (retiro) commiteado como `chore(admin): retire Python fallback`; tag `v1.x-python-final` en `cefdd9f`; rollback: `git revert` o `git checkout v1.x-python-final -- admin/product_manager/`                                                                                                                                                                                  |

Status values: `TODO | IN PROGRESS | DONE | BLOCKED (reason) | REJECTED (rationale)`.

### Dependency graph

```text
056 executable evidence
 ├─► 057 authenticated write boundary
 │    ├─► 058 publication + path safety ─┐
 │    ├─► 059 catalog invariants ────────┼─► 062 durable change control
 │    │    ├─► 060 interchange ──────────┘    ├─► 063 media workbench
 │    │    ├─► 064 remote sync ◄──────────────┤
 │    │    └─► 065 canonical contracts ───────┼─► 066 storefront curation
 │    └─► 067 bounded backups ◄───────────────┘
 ├─► 068 dependency reconciliation
 └─► 061 operator parity (after 059 + 060)

056–068 all DONE ─► 069 shadow certification, cutover, Python retirement
```

Plans 063, 064, 065, 067, and 068 may run in parallel after their listed
dependencies. Plans 063 and 066 both consume change-set contracts and should not
redefine them. Plan 069 is a hard terminal gate and must not absorb unfinished
implementation from another plan.

### Finding coverage matrix

| Finding                                          | Plan     | Acceptance summary                                                  |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------- |
| F01 partial/read-only canonical runtime          | 057      | one enumerated mutation policy; explicit operator/read-only startup |
| F02 missing per-launch authentication            | 057      | in-memory launch credential required for every mutation             |
| F03 unrelated/option-injected publication paths  | 058      | server-owned manifest, `--`, exact staged set, index restoration    |
| F04 change-set ID filesystem escape              | 058      | immutable constrained IDs and canonical containment                 |
| F05 repository-stored sync token                 | 057      | external secret provider, redacted response/files/logs              |
| F06 declarative certification and absent TS CI   | 056      | current-SHA evidence, real browser coverage, required CI            |
| F07 broken browser import contract               | 060      | full records preserved; preview-bound atomic apply                  |
| F08 page-wide bulk and partial reorder           | 059      | stable selection and catalog-global reorder command                 |
| F09 incomplete product revision/history metadata | 059, 062 | one revision per edit; exact append-only history                    |
| F10 volatile/incomplete undo/history             | 062      | durable revision-aware undo/redo after restart                      |
| F11 unsafe category identity/deletion            | 059      | canonical resolution, full-catalog usage, reassignment              |
| F12 media stubs/direct writes                    | 063      | durable staged jobs and atomic content+asset apply                  |
| F13 remote sync 501                              | 064      | queue, push/pull, retry, cursor, conflict lifecycle                 |
| F14 unenforced change-set state machine          | 062      | legal domain transitions and draft-driven mutations                 |
| F15 three drifting content contracts             | 065      | one field policy and zero unexplained consumer diffs                |
| F16 invalid/incomplete storefront editing        | 066      | validated structured editors and atomic projection                  |
| F17 missing operator utilities                   | 060, 061 | JSON/CSV plus filters, duplicate, pull, doctor, prefs/help          |
| F18 false idempotent replay responses            | 059      | original status/body/fingerprint persisted across restart           |
| F19 unbounded synchronous backups                | 067      | protected retention and paginated/non-blocking listing              |
| F20 manifest/lock dependency drift               | 068      | narrow deterministic dependency reconciliation                      |
| F21 contradictory cutover/docs/CI                | 069      | evidence-generated status and reversible retirement                 |

---

## Cola vigente — Auditoría 8: release candidate del Content Manager TS (post-plan 069)

Auditoría profunda del 2026-08-11 (4 subagentes + verificación empírica:
probes de traversal, sync pull, change-set apply, intents OG, filtro de
descuento, cap de 50) sobre el release candidate `cefdd9f`. El retiro de
Python (plan 069) se ejecutó el mismo día de forma revertible; los blockers
P0 (086–089) se cerraron/continúan sobre el árbol post-retiro.

**Cola cerrada el 2026-08-12**: 086–097 todos DONE. Gates finales en verde:
`npm run validate` y `npm run validate:release` (exit 0) sobre `main`
(`172972e`). Ítems documentados como diferidos: search/filtro/expand de
categorías (096), OG lifecycle automático (096, el workbench lo cubre) y
media relocation (097).

### Finding coverage matrix (Auditoría 8)

| Finding (resumido)                                                                    | Plan             |
| ------------------------------------------------------------------------------------- | ---------------- |
| F1 pull sync colisiona con command_id fijo (pérdida silenciosa)                       | 086              |
| F2 change-set apply sin allowlist (rev/order/id/field_last_modified inyectables)      | 087              |
| F3 push marca synced antes de aplicar local; snapshot sin validación zod; lock stale  | 086              |
| F4 reorder/bulk con scope de página invisible; bulk miente conteos; undo prematuro    | 088              |
| F5 intents OG inaplicables (output canónico fuera de staging → 422 siempre)           | 089              |
| F6 route policy incompleta (9 rutas); error envelope filtra paths; containment prefix | 090              |
| F7 export UI ausente; filtro descuento inexistente; imágenes sin fallback; confirms   | 091              |
| F8 arch/perf: description sin rev, sharp sin declarar, sin cache, N+1s, 3 patrones    | 092              |
| F9 UX: sin nav persistente, sin tokens, feedback ×3, dialogs sin trap, contraste      | 093              |
| F10 god module ProductsPage 1467 líneas; guards copiados; errores por string-match    | 094              |
| F11 parity: purge, inline editing, revert por producto, galería AVIF                  | 095              |
| F12 parity: delete con reasignación, bundle price, nav-groups, OG lifecycle, picker   | 096              |
| F13 parity: auto-sync, shortcuts, multi-select bulk, undo/redo, relocation, history   | 097              |
| F14 path traversal — **refutado empíricamente** (8 variantes; Fastify normaliza)      | hardening en 090 |

### Orden de ejecución y estado

<!-- markdownlint-disable MD060 -->

| Plan                                                          | Título                                                                                  | Priority | Effort | Depends on    | Status                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------- | ------ | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [086](archive/086-fix-sync-integrity.md)                      | Integridad de sync (pull collision, synced prematuro, snapshot sin validar, lock stale) | P0       | M      | —             | DONE — 2026-08-11: command_id derivado por contenido, synced solo tras apply local, snapshot validado con productSchema, lock TTL 5 min; +5 tests (el de doble pull caza el bug original); 472 tests, e2e 19/19, certify 30/30                                                                                                     |
| [087](archive/087-change-set-field-allowlist.md)              | Allowlist de campos en change-set apply                                                 | P0       | S      | —             | DONE — 2026-08-11: EDITABLE_PRODUCT_FIELDS como fuente única, guard en applier (create∪id, edit estricto) + validación en POST/PATCH (422 INVALID_OP_FIELD); +5 tests (apply sobre CS escrito a disco con rev inyectado → 422, producto intacto); 477 tests, certify 30/30                                                         |
| [088](archive/088-bulk-reorder-scope-pagination.md)           | Scope real de bulk/reorder + paginación visible                                         | P0       | M      | —             | DONE — 2026-08-11: paginación UI (Prev/Next, X–Y de N, reset por filtro), debounce+race guard, bulk con ámbito explícito + confirm, undo post-success, reorder 409 si parcial + disabled con filtros; scope=all+filters en API; +4 tests API + e2e aislado (fixture 80, :3102); 481 tests, certify 30/30                           |
| [089](archive/089-fix-og-media-workbench.md)                  | Workbench OG aplicable (staging honesto)                                                | P0       | S      | —             | DONE — 2026-08-11: apply OG verifica el canónico (existente/ausente, 422 fail-closed) y transiciona sin promote; output_kind canonical; UI crea OG con target correcto (antes 400 — la creación nunca funcionó); +4 tests; 485 tests, certify 30/30                                                                                |
| [090](archive/090-security-posture-route-policy-errors.md)    | Route policy completa + error envelope + contención                                     | P1       | S–M    | —             | DONE — 2026-08-11: 76 rutas cubiertas (contrato bidireccional), /diff read, setErrorHandler central sin paths (11 sitios convertidos), isContainedWithin por segmentos (media+static), sanitizeUserMessage; +8 tests; 493 tests, certify 30/30                                                                                     |
| [091](archive/091-catalog-ux-gaps-exports-discount-images.md) | Export UI, filtro descuento, imágenes robustas, confirms                                | P1       | M      | 088           | DONE — 2026-08-11: filtro descuento en API+UI (sort % consistente), badge de filtros + Limpiar, export JSON/CSV con filtros, ProductImage con placeholder, confirms destructivos; +2 API +2 e2e; 495 tests, certify 30/30                                                                                                          |
| [092](archive/092-architecture-performance-quick-wins.md)     | Quick wins arch/perf (rev, sharp, cache, N+1, patrones)                                 | P1       | M      | —             | DONE — 2026-08-11: description con rev/metadata, sharp declarado, cache mtime+size con invalidación, headers+cache-control+compress+sin sourcemap, N+1 eliminados (history/import/pull en batch), zod en storefront PUT, 9 símbolos muertos borrados, image_path validado (fixtures legacy actualizados); 498 tests, certify 30/30 |
| [093](archive/093-ux-foundations-nav-tokens-feedback.md)      | Fundamentos UX (nav, tokens, feedback, a11y)                                            | P1       | M–L    | 088, 091      | DONE — 2026-08-11: nav persistente (11 rutas, aria-current, 7 navs de página eliminadas), tokens+estilos base+densidad+alto contraste, Feedback único, errores de operación inline (no destruyen forms), useDialog con trap/Escape, aria-sort, i18n es (PublicationPage/MediaPage); +4 e2e UX; 499 tests, certify 30/30            |
| [094](archive/094-refactor-products-page.md)                  | Refactor ProductsPage (split en hooks/components)                                       | P2       | L      | 088, 091, 093 | DONE — 2026-08-11/12: códigos tipados (0 string-matches, 422 vs 409 corregido), requireWriteMode (15 guards), 6 componentes + hook extraídos; ProductsPage 1778→627 líneas; tests estáticos re-apuntados a ProductList; 499 tests, certify 30/30                                                                                   |
| [095](archive/095-catalog-parity-purge-inline-revert-avif.md) | Purge, inline editing, revert por producto, galería AVIF                                | P2       | M      | 087, 088      | DONE — 2026-08-12: op purge (before-evidence, inverso = recreate), DELETE /products/:id, revert por producto (semántica base/resulting rev), inline editing (price/discount/stock), galería AVIF-first; rutas registradas en policy; +2 API +2 e2e; 501 tests, certify 30/30                                                       |
| [096](archive/096-categories-storefront-parity.md)            | Delete con reasignación, bundle price, nav-groups, OG                                   | P2       | M      | 088, 090, 089 | DONE — 2026-08-12: delete con reassign (scan completo, write rev-guarded, 409/422), bundle price, PATCH nav-groups + UI, auto-slug; OG lifecycle documentado como diferido (workbench 089 lo cubre); picker con filtro; +2 API; 503 tests, certify 30/30                                                                           |
| [097](archive/097-operator-parity-batch.md)                   | Auto-sync, shortcuts, bulk selección, undo/redo, relocation, history                    | P2       | L      | 086, 088      | DONE — 2026-08-12: auto-sync 60s (cleanup onClose), shortcuts CRUD con guards, multi-select con scope selection, undo/redo 20 niveles en sessionStorage, import en history, commit message autogenerado, polling 30s, cap 20/producto; relocation diferido documentado; +1 API +2 e2e; 504 tests, certify 30/30                    |

<!-- markdownlint-enable MD060 -->

Regla: los P0 (086–089) se priorizan sobre el resto; 086 habilita 097,
089 habilita 096 (OG lifecycle), 088 habilita 091/093/094/095/096/097.
El retiro de Python (069) ya está ejecutado y es revertible.

### Considerado y rechazado (Auditoría 8)

- **Path traversal en el static handler** (`app.ts:298-349`) — **refutado
  empíricamente de nuevo**: 8 variantes (`..`, `%2e%2e`, `%2f`, dobles) contra
  servidor vivo devuelven 404/SPA; Fastify normaliza antes del handler.
  Queda como hardening defensivo dentro del plan 090 (contención post-resolve).
- **Credential impresa en stdout al arrancar** (`start.ts:57-60`) — por diseño
  (plan 071), loopback; nota de awareness.
- **Zod `z.string().url()` deprecado** (`syncAdapter.ts:5`) — cosmético, sin
  fecha de remoción.
- **Bulk/purge sin restore** — purge es irreversible por diseño (history +
  backup automático como evidencia).

---

## Cola vigente — Auditoría 3 (residual)

El grueso de la Auditoría 3 está `DONE` (025–029, 032–037, 019, 024, 026, 027,
035); el detalle de waves y gates quedó en
[`archive/README-history.md`](archive/README-history.md). Siguen vigentes:

| Plan                                                   | Título                                   | Priority | Effort | Depends on | Status                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ---------------------------------------- | -------- | ------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [030](archive/030-make-product-store-durable.md)       | Hacer durable el ProductStore            | P1       | L      | —          | DONE — 2026-08-12: protocolo de commit recuperable de dos archivos (tmps + manifest + backups), recovery determinista (par viejo o nuevo completo), fs inyectable, staging en clones con caché publicada post-commit; 7 límites de fault-injection + no-op durable (10 tests); 428 root tests, build verde |
| [031](archive/031-trim-unused-browser-runtime.md)      | Retirar Partytown y reducir Bootstrap JS | P2       | M      | 025        | DONE — 2026-08-12: Partytown retirado, Bootstrap plugin barrel explícito, validado por E2E/Build (commit 05670b5)                                                                                                                                                                                          |
| [038](archive/038-spike-private-funnel-measurement.md) | Spike de medición privada del funnel     | P3       | S      | 037        | DONE — 2026-08-12: spike → ADR 0010 (contracto de medición privada del funnel, commit 1a9f5af)                                                                                                                                                                                                             |

Gate residual: `npm run validate` más los E2E focalizados de cada plan; el gate
final de la cola es `npm run validate:release`.

---

## Auditoría 4 — residual Python (Content Manager Tk)

> El plan 055 reemplazó como destino los planes 050–052 y 054
> (`SUPERSEDED`/`ABSORBED`); 039 y 048 están `DONE`. Los planes 040–047 y 049
> quedaron `SUPERSEDED` el 2026-08-11: con el retiro de Python (plan 069) sus
> capacidades viven en el Content Manager TS (plan 055 + 056–068). Todos ellos
> están archivados en `plans/archive/` (040–049 el 2026-08-13). Histórico
> completo (waves, gates por wave, política de rollback, gate de aceptación)
> en [`archive/README-history.md`](archive/README-history.md).

Todos los cambios de implementación de estos planes eran limitados a
`admin/product_manager/` (retirado; frontera de rollback `v1.x-python-final`).

| Plan                                                            | Título                                      | Priority | Effort | Depends on           | Status                                                         |
| --------------------------------------------------------------- | ------------------------------------------- | -------- | ------ | -------------------- | -------------------------------------------------------------- |
| [040](archive/040-preserve-product-state-in-bulk-operations.md) | Preservar metadata en operaciones masivas   | P1       | S      | 039                  | SUPERSEDED — cubierto por TS (059: bulk con revisión/metadata) |
| [041](archive/041-stage-media-mutations-until-save.md)          | Hacer transaccionales los cambios de medios | P1       | M      | 039                  | SUPERSEDED — cubierto por TS (063: media workbench)            |
| [042](archive/042-reorder-products-by-identity.md)              | Reordenar por identidad real                | P1       | S      | 039                  | SUPERSEDED — cubierto por TS (059: reorder por identidad)      |
| [043](archive/043-preserve-sync-conflicts.md)                   | Preservar conflictos hasta resolución       | P1       | S      | 039                  | SUPERSEDED — cubierto por TS (064: conflictos durables)        |
| [044](archive/044-unify-discount-invariant.md)                  | Unificar invariante de descuentos           | P2       | S      | 039; 040 recomendado | SUPERSEDED — cubierto por TS (074: discount ≤ price)           |
| [045](archive/045-make-publication-safe-and-truthful.md)        | Publicación acotada, preflighted y veraz    | P1       | M      | 039                  | SUPERSEDED — cubierto por TS (058/072: publication scoped)     |
| [046](archive/046-run-git-operations-off-ui-thread.md)          | Ejecutar Git fuera del hilo Tk              | P1       | M      | 039, 045             | SUPERSEDED — cubierto por TS (job runner + Git no bloqueante)  |
| [047](archive/047-centralize-product-manager-configuration.md)  | Centralizar configuración tipada            | P1       | M      | 039                  | SUPERSEDED — cubierto por TS (057: credential/env + settings)  |
| [049](archive/049-retire-dormant-sqlite-store.md)               | Retirar store SQLite dormido                | P3       | S      | 036                  | SUPERSEDED — SQLite retirado con Python (ADR 0009)             |

Gate residual: retirado con la superficie Python (plan 111) — el CI del
admin es TypeScript (`admin.yml` → `admin/content-manager/`).

---

## Histórico

El registro completo de auditorías 1–4 (pipelines de 24 planes, tablas maestras,
waves con gates, findings rechazados) está en
[`archive/README-history.md`](archive/README-history.md). Los planes `DONE`
están en [`archive/`](archive/), con sus statuses registrados en las tablas de
este README.
