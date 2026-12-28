# Plan 296: MCP de negocio local + dominio privado de precios, costos y promos

> **Executor instructions**: Plan de implementación por fases. La Fase 1
> (MCP base + catálogo + git) se construye primero y debe quedar verde antes
> de tocar precios. No agregues campos de costo/margen a
> `data/product_data.json`: el repo y el sitio son públicos.
>
> **Drift check (run first)**:
> `git diff --stat 8958d656..HEAD -- admin/content-manager/src/server/routes/publication.ts admin/content-manager/src/server/adapters/gitAdapter.ts admin/content-manager/src/domain/products/productService.ts admin/content-manager/src/server/security/routePolicy.ts package.json .gitignore`

## Status

- **Priority**: P1 (operación del negocio)
- **Effort**: L (4 fases; la Fase 1 es M)
- **Risk**: MEDIUM–HIGH (datos privados, scraping, escrituras de catálogo)
- **Depends on**: 095 (purga reversible), 217 (precedente `data/.comms/`), 284 (copias generadas), 288 (runbook de catálogo), 291 (pull/push honestos)
- **Category**: operations / business tooling
- **Planned at**: commit `8958d656`, 2026-12-03
- **Estado**: PARTIAL — sin trabajo activo: Fases 1, 1.5, 2, 3a y 4a verdes; Fase 3b (scraper Líder/snapshots/sync) BLOCKED por Akamai/Queue-it + captcha PerimeterX; Fase 4b (superficie extendida/programación activa) DEFERRED (triggers en `DEFERRALS.md`).

## Why this matters

El catálogo se opera a mano o con agentes que reescriben JSON. No existe una
superficie estable para que Codex, Claude Code u OpenCode creen, actualicen,
archiven o borren productos sin reimplementar las reglas del admin. Tampoco
existe un lugar privado para costo de reposición, competencia, margen y promos:
`data/product_data.json` se publica en `dist/data/product_data.json` y el
repositorio es público.

Este plan entrega dos cosas sobre una sola fuente de verdad:

1. Un MCP local (stdio) que es **cliente de la API** del Content Manager, no un
   escritor directo de JSON. Conserva `rev`, idempotencia, change-sets,
   escritura atómica y publicación.
2. Un dominio privado de precios en el admin (`data/.pricing/`, gitignored) con
   auditoría de margen, mapeo a Líder, promos y ofertas; compartido por la UI y
   el MCP.

## Hechos verificados del repo

- Node 24.x; workspaces `astro-poc` y `admin/content-manager`.
- Admin Fastify en `127.0.0.1:3000`; `ADMIN_MODE=operator` para escribir;
  `x-admin-credential` para peticiones no loopback; loopback exento.
- `POST /api/v1/products` y `PATCH /api/v1/products/:id` usan
  `CommandEnvelope` (`command_id`, `base_revision`, `payload`), idempotencia y
  `runCatalogCommand`.
- `DELETE /api/v1/products/:id` es purga con change-set y snapshot `before`;
  el undo crea un change-set inverso que hay que aplicar.
- `POST /api/v1/publications` hace preflight, validaciones, stage y commit solo
  de rutas del manifest; `push` es opcional. `POST /api/v1/git/pull` hace
  `pull --rebase`; `POST /api/v1/git/push-pending` recupera commits sin push.
- `GitAdapter` no tiene merge. El repo usa PRs y `gh` está autenticado.
- `data/.comms/` es el precedente de estado privado gitignored.
- `data/backups/` y `data/backups-index.json` **no** están en `.gitignore`.
- `lider.cl` publica `robots.txt` con `Disallow: /search*`,
  `/catalogo/product*`, `/supermercado*`.
- Playwright está en el stack; `package-lock.json` fija `1.65.0`.

## Decisiones cerradas

| Tema                        | Decisión                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------- |
| Moneda                      | CLP entero; formato `es-CL`.                                                        |
| Fuente de costo/competencia | Líder online, comuna Macul.                                                         |
| Productos no-Líder          | Costo manual; sin competidor automático.                                            |
| Base de costo               | `promo_price` si hay promo activa; si no, `regular_price`; manual si aplica.        |
| Margen mínimo               | 20% + $500 CLP.                                                                     |
| Pass-through de promo       | 100% del ahorro, nunca por debajo del piso.                                         |
| Fin de promo                | Mostrar siempre piso regular y oferta sostenible; `riesgo_fin_promo`.               |
| Borrado                     | Archivar primero; purga con `confirm: true`; snapshot en history; sin undo por API. |
| Superficie                  | MCP + UI sobre el mismo dominio y la misma API.                                     |
| Merge                       | PRs vía `gh` con checks verdes y confirmación; sin merge local arbitrario.          |
| Scraper                     | Playwright opt-in, worker separado; Scrapling/Camoufox como adapter alternativo.    |
| Arranque del admin          | El MCP no lo arranca; health check y error accionable.                              |
| Escrituras MCP              | `EBANO_ALLOW_WRITES=1` obligatorio; por defecto solo lectura.                       |

## Correcciones incorporadas de la revisión adversarial (2026-12-03)

- **`publish` no empuja a `main`/`master`.** La tool consulta `git/status` y
  rechaza `push: true` en ramas protegidas. El flujo es rama + PR; publicar en
  `main` queda como operación manual de la UI, no del LLM.
- **`merge_pr` exige `headRefOid` y checks no vacíos.** Usa
  `gh pr merge --match-head-commit <sha>`, `MERGEABLE`, `CLEAN`, sin cambios
  solicitados y todos los checks verdes. `allow_no_checks` es opt-in explícito.
- **La purga no tiene undo por API.** `DELETE /products/:id` aplica un change
  set de purga directamente y registra el `before` en el historial, pero **no
  persiste el change set**; por eso `/change-sets/:id/undo` responde 404
  (verificado 2026-12-03). La recuperación es manual desde el snapshot del
  historial (`GET /api/v1/history`); los backups locales solo existen si se
  crearon aparte. La tool devuelve el id de correlación y no promete undo.
- **Pricing tendrá un solo escritor.** El worker de scraping no escribirá
  `pricing.json`: enviará snapshots al admin (`POST /pricing/snapshots`), que
  persiste bajo lock. Así no se pierden mappings editados por UI/MCP.
- **La oferta tendrá ciclo de vida.** `offer.status`
  (`pending|applied|expired|reverted|failed`), `offer_id`,
  `catalog_rev_at_apply`, `previous_discount` y bloqueo de `publish` si una
  oferta venció. La aplicación catálogo↔pricing será una saga/outbox, no dos
  escrituras sueltas.
- **Costo vs competencia separados.** `cost_source` y `competitor_source` no
  son el mismo campo. El modelo de Fase 2 añade `pack_quantity`, `unit`,
  `promo_type`, `promo_limit_qty`, `landed_cost` y `tax_included`.
- **Spike antes del schema.** Antes de congelar el modelo de Fase 2, un spike
  de 20 productos de Líder valida precio regular, promo, fin de promo, pack y
  EAN/SKU. Si falla, el flujo manual/CSV es el camino primario.
- **Markup vs margen.** La fórmula actual (`costo × 1.20 + 500`) es markup
  sobre costo. Se nombrará `min_markup_percent` y se confirmará con el dueño
  antes de implementar el dominio; si pidió margen sobre precio, la fórmula
  cambia a `ceil((costo + 500) / 0.8)`.
- **Confirmación no es aprobación humana.** `confirm: true` protege contra
  accidentes, no contra prompt injection. La Fase 2 puede añadir aprobación
  out-of-band en la UI; mientras tanto, el MCP escribe solo con
  `EBANO_ALLOW_WRITES=1` y los destructivos exigen archivado previo.

## Arquitectura

```
Codex / Claude Code / OpenCode
            │ stdio (MCP)
            ▼
  admin/business-mcp  (Node 24, TS)
            │ HTTP 127.0.0.1:3000 /api/v1
            ▼
  admin/content-manager (Fastify, único escritor)
     ├── catálogo existente (ProductService, change-sets, publicación)
     ├── dominio pricing (nuevo) ──► data/.pricing/pricing.json (gitignored)
     ├── worker pricing (Playwright, opt-in) ──► lider.cl online (Macul)
     └── UI Precios (React)
```

El MCP no escribe archivos ni ejecuta `git` local arbitrario. Publica por el
flujo del admin y mergea PRs por `gh`. El scraper nunca corre dentro de una
tool: es un worker separado para que un bloqueo de Líder no tumbe el admin.

## Fórmulas y estados (Fase 2)

```
precio_efectivo = price - discount
costo = promo_activa ? snapshot.promo_price : (lider ? regular_price : manual.cost)
piso = ceil(costo * 1.20) + 500
piso_regular = ceil(regular_price * 1.20) + 500
margen = precio_efectivo - costo
descuento_maximo = max(0, precio_efectivo - piso)
oferta_100 = precio_efectivo - max(0, regular_price - promo_price)
oferta_agresiva = max(oferta_100, piso)
oferta_sostenible = max(precio_efectivo - ahorro, piso_regular)
riesgo_fin_promo = promo_activa && oferta_agresiva < piso_regular
```

Estados por prioridad: `bajo_costo`, `bajo_piso`, `riesgo_fin_promo`,
`dato_vencido`, `sin_mapeo`, `no_comparable`, `ok`. Advertencias:
`vigencia_desconocida`, `precio_bajo_piso_regular`, `sin_oferta_sostenible`,
`margen_negativo`.

## Fase 1 — MCP base + catálogo + git

**Entregable**: workspace `admin/business-mcp`, servidor stdio, cliente HTTP,
tools de catálogo y publicación/git, tests sin red, documentación de clientes.

- [x] Workspace `admin/business-mcp` con `package.json`, `tsconfig`,
      `vitest.config.ts`, `eslint.config.mjs`.
- [x] `config.ts` con URL loopback, credencial opcional, timeout, write flag y
      `gh`.
- [x] `adminClient.ts` con health/bootstrap, productos, change-sets, jobs,
      git y publicación; errores accionables.
- [x] `ghClient.ts` con `pr view --json`, evaluación de checks y
      `pr merge --squash --delete-branch`.
- [x] Tools: estado, catálogo (search/get/history/create/update/bulk/archive/
      restore/delete), publicación (`preview`, `publish`, `git_sync`,
      `git_push_pending`, `job_status`) y `merge_pr`.
- [x] Escrituras bloqueadas por defecto; `confirm` en delete/publish/merge.
- [x] Tests unitarios e integración MCP con transporte en memoria.
- [x] README con configuración para Codex, Claude Code y OpenCode.
- [x] Scripts raíz `mcp:*`, lint-staged, CI y `.gitignore` del workspace.

**Criterio de aceptación**: `npm run mcp:lint`, `mcp:typecheck`, `mcp:test` y
`mcp:build` verdes; el MCP lista tools, hace CRUD contra un admin fake y
bloquea escrituras sin flag.

## Fase 2 — Dominio de precios + UI + captura manual

- [x] **Spike 2.0**: 20 productos de Líder online Macul; validar precio
      regular, promo, fin de promo, pack y EAN/SKU antes de congelar el schema.
      **Resultado (2026-12-27)**: `curl -sSI https://www.lider.cl/` devuelve
      `HTTP/2 307` con `location: /blocked?...` y `x-queueit-connector: akamai`
      (bloqueo Akamai/Queue-it). Se aplica el fallback previsto: captura
      manual/CSV como camino primario; el schema Fase 2 ya contempla
      `pack_quantity`, `unit`, `promo_type`, `promo_limit_qty`, `landed_cost`,
      `tax_included`, EAN/SKU. Fase 3 queda bloqueada (ver `DEFERRALS.md`).
- [x] `shared/schemas/pricing.ts`, `shared/pricing-math.ts` y tests de tabla;
      `cost_source`/`competitor_source`, `pack_quantity`, `unit`,
      `promo_type`, `promo_limit_qty`, `landed_cost`, `tax_included`.
- [x] `PricingRepository` sobre `data/.pricing/pricing.json`, backups atómicos,
      `rev`, lock y `.gitignore`.
- [x] Ciclo de oferta (`offer.status`, `offer_id`, `catalog_rev_at_apply`,
      `previous_discount`) y saga/outbox catálogo↔pricing.
- [x] Rutas `/api/v1/pricing/*` + `ROUTE_POLICY` + OpenAPI + contrato.
- [x] UI `/pricing`: Auditoría, Mapeo, Ajustes; modo read-only.
- [x] Import/export CSV de mapeo y costos manuales.
- [x] Tools MCP `pricing_audit`, `pricing_coverage`, `pricing_product`,
      `pricing_map`, `pricing_unmap`, `pricing_record`, `pricing_settings`.
- [x] Guardrail: `.pricing` ignorado, fuera del manifest, sin campos de costo
      en el schema de producto; escanear JSON crudo y backups.
- [x] `data/backups/` y `data/backups-index.json` en `.gitignore`.

**Criterio de aceptación**: con datos manuales, UI y MCP muestran bajo costo,
bajo piso, cobertura y margen; el mapeo persiste; no hay datos privados en git.

### Resultado de ejecución Fase 2 (2026-12-27)

- **Commits**: `d2bf3296` (admin: dominio/API/UI/CSV) y `22bbe65a` (MCP:
  tools de precios + integración real).
- **Spike 2.0**: bloqueado por Akamai/Queue-it (`HTTP/2 307` → `/blocked`,
  `x-queueit-connector: akamai`); se activó el fallback manual/CSV sin
  congelar promesas de scraping. Fila `BLOCKED (plan 296 F3)` en
  `docs/operations/DEFERRALS.md`.
- **Dominio**: `shared/schemas/pricing.ts`, `shared/pricing-math.ts`,
  `shared/pricing-csv.ts`; fórmula confirmada markup sobre costo
  (`piso = ceil(costo × (1 + min_markup_percent/100)) + fixed_fee_clp`,
  defaults 20% + $500 CLP); estados por prioridad y advertencias; tests de
  tabla de piso/estado/CSV/round-trip.
- **Persistencia**: `PricingRepository` sobre
  `data/.pricing/pricing.json` (gitignored, `0600`, backups atómicos
  `pricing.json.backup_*`, `rev` optimista y lock de servicio); SKU
  canonicalizado a id; import/export CSV; saga de oferta con outbox
  (`offer.status`, `offer_id`, `catalog_rev_at_apply`, `previous_discount`)
  y reversión/reconciliación.
- **API/UI**: 15 rutas `/api/v1/pricing/*` en `ROUTE_POLICY` + OpenAPI
  (snapshot `openapi.d.ts` regenerado) con `Cache-Control: no-store`; UI
  `/pricing` (Auditoría, Mapeo, Ajustes) con modo read-only y CSV; nav/atajo
  `g r`; E2E `pricing.spec.ts` (2/2).
- **MCP**: tools `pricing_audit`, `pricing_coverage`, `pricing_product`,
  `pricing_map`, `pricing_unmap`, `pricing_record`, `pricing_settings`;
  escrituras bloqueadas sin `EBANO_ALLOW_WRITES=1`; `expected_rev` opcional
  con un reintento ante 409; tipos derivados del OpenAPI; integración real
  MCP→AdminClient→Fastify persiste en `data/.pricing/`.
- **Guardrail**: `data/.pricing/` y backups ignorados/fuera del manifiesto;
  test `pricingPrivacy.test.ts` escanea `product_data.json` crudo, backups
  locales y claves de `productReadSchema`/`productSchema`; `data/backups/` y
  `data/backups-index.json` ya cubiertos por `.gitignore`.
- **Verificación**: `npm test` root **95/669**, admin **138/1127**, MCP
  **12/114**; `npm run mcp:validate`, `npm run lint`, `npm run typecheck`,
  `npm run lint:md`, `npm run guardrails`, `npm run check:plans`,
  `npm run admin:build` y E2E de precios en verde; guardrail de privacidad
  sin datos privados en git.
- **Pendiente**: Fases 3b y 4. La Fase 3b (scraper Líder/snapshots/sync) está
  bloqueada por Akamai/Queue-it (también en Chromium: captcha PerimeterX); la
  Fase 4 (pulido) no está iniciada.

## Fase 3 — Ofertas, gate de publish y scraper Líder

La Fase 3 se divide en dos alcances separables (enmienda 2026-12-27):

- **3a — Ofertas y bloqueo de publish (sin red, ejecutable ya)**: cierra los
  invariantes de oferta que no dependen de acceder a Líder.
- **3b — Scraper Líder + snapshots + sync (BLOCKED)**: requiere extracción
  real de Líder; snapshots/worker/fixtures no se inventan sin spike.

### Fase 3a — Ofertas y bloqueo de publish (sin red)

- [x] Ciclo de oferta/saga/outbox, endpoints `/pricing/offers*` y UI
      (revertir/reconciliar) ya entregados en Fase 2 (`d2bf3296`).
- [x] Extracción de `promo_price`/`promo_ends_at` (campos Fase 2);
      ofertas agresiva/sostenible; `riesgo_fin_promo` contra la oferta
      aplicada, no solo la tentativa (test de tabla primero): si hay oferta
      aplicada con descuento coincidente se evalúa `efectivo < piso_regular`;
      si no, la tentativa `oferta_agresiva < piso_regular`.
- [x] Tools `pricing_promos`, `pricing_apply_offer`, `pricing_revert_offer`
      (escrituras con `EBANO_ALLOW_WRITES=1` y `confirm: true`).
- [x] Bloqueo de `publish` si una oferta venció y no se revirtió: preview,
      rechazo al agendar (409 `PRICING_OFFERS_EXPIRED`) y re-chequeo al
      ejecutar publicaciones programadas; `pricing.json` ausente = no-op,
      ilegible = fail-closed (`PRICING_UNREADABLE`) con mensaje accionable
      (solo `offer_id`/`product_id`, sin costos).

### Fase 3b — Scraper Líder + snapshots + sync (BLOCKED)

- [x] Alinear/verificar Playwright y Chromium antes de la fase: el repo usa
      `@playwright/test@1.66.1` (posterior al pin 1.65 del plan) y Chromium
      headless abre; la prueba de Líder en navegador llegó a captcha
      PerimeterX («Robot or human?»), no a producto.
- [ ] Spike de Líder online Macul (si no se cerró en Fase 2.0): JSON, DOM,
      JSON-LD, promo, vigencia, pack y límites de compra. **Bloqueado**:
      `curl` da `307 /blocked` (Akamai/Queue-it) y Chromium cae en captcha.
- [ ] `liderAdapter` con fixtures y tests sin red.
- [ ] Worker `pricing-sync` con lock, rate limit 3–8 s, máximo 50, caché 12 h,
      backoff y parada ante captcha/429. **El worker no escribe el archivo**:
      envía snapshots al admin.
- [ ] `POST /pricing/sync` y `POST /pricing/snapshots`, UI Sync y tool MCP
      `pricing_sync`.
- [ ] Smoke manual y cron/systemd documentado; cobertura 196 productos con
      oldest-first o varias corridas/día.

**Criterio de aceptación**: 3a deja `publish` bloqueado ante ofertas vencidas
y MCP/UI muestran ofertas con su riesgo; 3b (corrida real que actualiza
productos mapeados, registra fallos sin romper el admin y UI/MCP muestran la
oferta con su riesgo) queda pendiente hasta desbloquear Líder.

### Resultado de ejecución Fase 3a (2026-12-27)

- **Commits**: `6375dbc3` (split spec 3a/3b), `d7cf2b6d` (admin: gate de
  publish + `riesgo_fin_promo` contra oferta aplicada), `079fe78e` (MCP: tools
  de ofertas).
- **Gate de publish**: helper puro `findBlockingExpiredOffers` (bloquea
  `applied` con `expires_at <= ahora` y `expired` sin revertir; ignora
  `reverted`/`failed` y ofertas futuras/abiertas) + `evaluatePricingOfferGate`
  (sin `pricing.json` = seed/pass; corrupto = fail-closed `PRICING_UNREADABLE`;
  bloqueo = `PRICING_OFFERS_EXPIRED` con `offer_id`/`product_id` y sin costos).
  Integrado en `POST /publications/preview`, `POST /publications` (409) y
  `runPublicationJob` (re-chequeo de programadas al disparar).
- **Riesgo fin de promo**: `findAppliedOffer` (oferta applied/expired cuyo
  descuento coincide con el catálogo) y `evaluateProductPricing(..., offers)`
  evalúan la oferta aplicada real; sin oferta aplicada se conserva la fórmula
  tentativa. Audit/coverage/detalle pasan `doc.offers`.
- **MCP**: `pricing_promos` (lectura: promos/riesgo/ofertas/outbox),
  `pricing_apply_offer` y `pricing_revert_offer` (escritura con
  `EBANO_ALLOW_WRITES=1` + `confirm: true` + `expected_rev` opcional con
  reintento); 28 tools en total; integración real MCP→admin aplica y revierte
  descuento en catálogo.
- **Pruebas**: `pricingOfferGate.test.ts` (4), `publicationPricingGate.test.ts`
  (5; incluye sin pricing, vencida por reloj, revertir, corrupto, programada
  que dispara vencida sin commit), tabla de oferta aplicada en `pricing.test.ts`
  y tools MCP. Admin **140 archivos / 1138 tests**, MCP **12 / 116**.
- **Pendiente**: Fase 3b (scraper Líder/snapshots/sync/worker/UI Sync/
  `pricing_sync`) sigue BLOCKED: `curl` da `307 /blocked` y Chromium cae en
  captcha PerimeterX. Fase 4 pendiente.

## Fase 4 — Pulido

La Fase 4 se divide en dos alcances separables (enmienda 2026-12-27):

### Fase 4a — Dashboard por categoría + recordatorios en UI (sin estado nuevo)

- [x] Dashboard de cobertura/margen por categoría: `GET /api/v1/pricing/coverage`
      añade `by_category: [{ category, summary }]` agrupado sobre las mismas
      evaluaciones (bucket `(sin categoría)`; `with_cost === 0` se muestra como
      «Sin cobertura», nunca margen 0% falso; totales cuadran con el summary
      global). Tabla/panel en `/pricing` (pestaña Dashboard).
- [x] Recordatorios derivados de ofertas: `offerReminders(offers, now, 72h)` →
      `vencidas_sin_revertir` + `por_vencer` (excluye `reverted`/`failed`;
      `expires_at` nulo no alerta); panel de notificaciones + contador en
      cabecera de `/pricing` con botones existentes Revertir/Reconciliar en
      Ajustes. Sin persistencia, sin scheduler y sin auto-reversión (DEFERRALS
      línea de auto-reversión intacta; v1 = recordatorio + botón).
- [x] Notificaciones derivadas de auditoría en `/pricing` (bajo costo/bajo piso
      con enlace a Auditoría); WhatsApp sigue manual (ADR 0011), sin canales
      externos.
- **Non-goals 4a**: sin cambios a `PricingDocument`/settings/`routePolicy`/gate
  de publish; sin programación activa (`starts_at`), sin reloj/scheduler, sin
  «leídas» persistentes, sin email/WhatsApp.

### Fase 4b — Superficie extendida (BLOCKED/DEFERRED)

- [ ] CSV avanzado, imágenes, categorías, bundles/destacados: sin spec ni
      demanda medida; bundles/destacados congelados por el deferral del motor
      de bundles (plan 312). Reabrir solo con pedido concreto del operador
      (caso de uso + datos).
- [ ] Programación activa de ofertas (inicio/fin automático y auto-reversión):
      requiere scheduler y contradice el deferral de auto-reversión vigente
      (trigger: incidente de oferta vencida). En 4a solo hay vencimiento
      programado (`expires_at` ya existente) + recordatorio manual.

### Resultado de ejecución Fase 4a (2026-12-27)

- **Commits**: `0a429400` (split 4a/4b + deferral 4b), `8bf1181d` (admin:
  `by_category`, Dashboard UI, recordatorios/notificaciones derivadas).
- **Dashboard**: `summarizePricingByCategory` agrupa las mismas evaluaciones
  (bucket `(sin categoría)`, orden es-CL; totales cuadran con el summary
  global); `GET /api/v1/pricing/coverage` añade `by_category` (OpenAPI y
  snapshot regenerados); UI pestaña Dashboard con tabla por categoría, «Sin
  cobertura» explícito cuando `with_cost=0` y fila Total.
- **Recordatorios/notificaciones**: `offerReminders(offers, now, 72h)` puro
  sobre `findBlockingExpiredOffers`/`findExpiringOffers`; panel derivado en
  `/pricing` (publicación bloqueada por vencidas, recordatorio por vencer 72 h,
  atención de margen) + contador en cabecera y salto a Auditoría/Ajustes; sin
  persistencia, scheduler, auto-reversión ni canales externos. WhatsApp sigue
  manual (ADR 0011).
- **Non-goals respetados**: sin cambios en `PricingDocument`/settings/
  `routePolicy`/gate de publish; `DEFERRALS` de auto-reversión intacto; 4b
  (CSV avanzado, imágenes, categorías, bundles y programación activa) queda
  DEFERRED con trigger de pedido concreto.
- **Pruebas**: `pricing.test.ts` (agrupación por categoría + expiring window),
  `pricingService.test.ts`/`pricingApi.test.ts` (by_category),
  `pricingPage.test.tsx` (offerReminders, Dashboard/Sin cobertura,
  notificaciones/contador) y E2E `pricing.spec.ts` (2/2 con Dashboard). Admin
  **140 archivos / 1143 tests**, MCP **12 / 116**; lint/typecheck/lint:md/
  guardrails/check:plans/admin:build verdes.

## Seguridad y privacidad

1. `data/.pricing/` gitignored; nunca en `product_data.json`, `dist/` ni el
   manifest de publicación.
2. El MCP solo habla con loopback por defecto; URL remota exige
   `EBANO_ALLOW_REMOTE_ADMIN=1` y HTTPS.
3. Credencial desde env, nunca en logs ni en respuestas.
4. `EBANO_ALLOW_WRITES=0` por defecto; destructivos exigen `confirm: true`.
5. `merge_pr` exige PR abierto, `MERGEABLE`, `CLEAN`, sin cambios solicitados,
   checks verdes y confirmación. Sin `--force`.
6. Scraper opt-in, bajo volumen, solo precios públicos, datos privados; no
   publicar precios de Líder en el storefront.
7. El admin sigue siendo el único escritor del catálogo.

## Verificación

```bash
npm run mcp:lint
npm run mcp:typecheck
npm run mcp:test
npm run mcp:build
npm run lint
npm run typecheck
npm test
npm run admin:test
```

Fase 2+ añade `npm run admin:test`, E2E de precios y `npm run validate`.

## Rollback

- Fase 1 es aditiva: quitar el workspace y los scripts `mcp:*` revierte todo.
- Fase 2 no toca el schema de producto; desactivar rutas/UI basta.
- Fase 3 se apaga con `PRICING_SCRAPER_ENABLED=0`.
- Los datos privados se conservan en `data/.pricing/` aunque se revierta código.
- Cada fase se revierte con `git revert <sha>`; no hay migraciones destructivas.

## Riesgos

| Riesgo                           | Mitigación                                                      |
| -------------------------------- | --------------------------------------------------------------- |
| Líder bloquea o cambia el HTML   | Adapter + fixtures + run log + fallback manual + sidecar.       |
| Mapping erróneo                  | `quality`, confirmación y revisión periódica.                   |
| Costo basado en promo            | Mostrar `piso_regular` y `riesgo_fin_promo`; oferta sostenible. |
| Oferta vencida sin revertir      | `offer.status`, bloqueo de `publish`, recordatorio y reversión. |
| Worker y admin escriben a la vez | El worker envía snapshots; el admin es el único escritor.       |
| Datos privados en repo público   | `.pricing` ignorado + guardrail + fuera del manifest.           |
| `publish` directo a `main`       | Guard de rama protegida; el flujo es rama + PR.                 |
| Merge con checks rojos           | `gh pr view` + checks verdes + `--match-head-commit`.           |
| Dos clientes MCP                 | Un solo admin, `rev`, lock e idempotencia.                      |
| Admin no corriendo               | Health check + error accionable; sin auto-arranque en v1.       |
| Publicación lenta                | Job id + `job_status`; espera acotada.                          |

## Deferrals

- `product_reorder` (requiere el catálogo completo y es fácil de romper) —
  reabrir si aparece una necesidad real.
- Auto-arranque del admin desde el MCP.
- Auto-reversión de ofertas al terminar la promo (v1: recordatorio + botón).
- Scrapling/Camoufox mientras Playwright sea suficiente.

## Fase 1.5 — Hardening pre-commit (Auditoría 14, 2026-12-12)

Agregado por `/improve deep` (Auditoría 14) tras vetar el WIP de la Fase 1
contra la fuente. **Nada de esto se numera como plan separado**: son
defectos de un artefacto aún sin commitear y se cierran aquí, en esta
rama, antes de dar la Fase 1 por verde. Evidencia: dos commits en la rama
(primero los tests rojos, después los fixes) y una nota por hallazgo en la
fila del plan 296 de `plans/README.md`. Orden sugerido: ejecutar antes el
plan 298 (integridad del admin: git fail-closed, stores atómicos, sync
pull, job-id de boot-recovery), porque el MCP hereda esas garantías; si
el 298 se demora, la Fase 1.5 igualmente no debe commitear el workspace
sin el bloque A.

### A. Alta del workspace (bloqueante: hoy `npm ci` falla)

- [x] Regenerar `package-lock.json` (`npm install --package-lock-only` en
      raíz): tres workspaces, `@modelcontextprotocol/sdk` presente, una
      sola copia de `zod@4.6.7`, dos de `typescript` (6.0.3 + 7.0.2).
      Verificar `HUSKY=0 npm ci` en un clon fresco.
- [x] `.gitignore`: agregar `data/history.json` (hoy untracked; lo escribe
      `historyRepository.ts:36`).
- [x] `tools/guardrails/canonical-tree.mjs`: extender `tracked()` a
      `admin/business-mcp` (hoy solo `admin/content-manager`, `:28`).
- [x] `.github/workflows/ci.yml`: job `unit-tests-mcp` espejando
      `unit-tests-admin`, en `needs` de `verify` (hoy solo lo cubre
      `admin.yml` path-filtered `admin/**`).
- [x] Cobertura: script `test:coverage` en el workspace, umbrales en su
      `vitest.config.ts` (convención lograda − 5, medir primero), pierna
      en el `test:coverage` raíz y `--coverage` en el job de `admin.yml`.
- [x] `package.json` lint-staged: `--ignore-pattern 'admin/business-mcp/**'`
      en los patrones genéricos (`:164-171`); aliases de CWD raíz en los
      overrides de `admin/business-mcp/eslint.config.mjs:39-57` (espejar
      `admin/content-manager/eslint.config.mjs:11-21`).
- [x] `.env.example`: sección `EBANO_*` (8 nombres de
      `admin/business-mcp/src/config.ts:96-122`, defaults desde su README;
      nunca valores). `test/env-surface.contract.test.js`: sumar
      `admin/business-mcp/src` a `SCAN_ROOTS` y detectar lectura vía
      parámetro `env` inyectado, con sonda negativa rojo→verde.

### B. Guardas de seguridad de las tools

- [x] `git_push_pending` sin chequeo de rama protegida
      (`src/tools/publication.ts:174-188`) mientras `publish` sí lo tiene
      (`:122-127`): bypass `publish(push:false)` en `main` + push-pending.
      Aplicar `isProtectedBranch` en ambas tools (decisión de este plan:
      publicación directa a `main` = manual, no del LLM); actualizar el
      test que fija el éxito en `main`
      (`test/publicationTools.test.ts:105-118`).
- [x] `product_purge` con `force:true` que saltea archive-first
      (`src/tools/catalog.ts:84,397-405`), contra la decisión de este plan:
      quitar `force`, exigir `is_archived`, actualizar su test
      (`test/catalogTools.test.ts:250-261`). `confirm`+`force` del mismo
      caller no son un chequeo independiente.
- [x] Validadores de imagen: rechazar `..` y `\` en
      `content-manager/src/shared/schemas/product.ts:63-66`,
      `tools/utils/product-contract.js:90-95` y
      `business-mcp/src/tools/catalog.ts:15-16` (el estricto es
      `media.ts:isSafeMediaPath:73-80`). Si el plan 298 se ejecuta antes
      y endurece los validadores del admin/tools, este bullet se limita
      a la copia del MCP; no duplicar criterio entre ambos.

### C. Correctness del cliente

- [x] `product_history` devuelve lo más viejo: `catalog.ts:205`
      `slice(-limit).reverse()` sobre la lista descendente del server
      (`historyRoutes.ts:291`). Cambiar a `slice(0, limit)`; fixture del
      fake con ≥3 entradas descendentes y aserción de orden exacto.
- [x] `product_bulk_update` crashea en replay deduplicado: el server
      devuelve `{command_id,status,resulting_revision,deduplicated:true}`
      sin `changes/changed/skipped` (`catalog-command.ts:112-119`). Tipos
      opcionales + espejar el manejo de `product_create` (`catalog.ts:237`).
- [x] Timeout desarmado al leer el body: `adminClient.ts:292-294` limpia
      el timer al resolver el fetch; `response.text()` (`:302,:328`) queda
      sin señal. Limpiar tras consumir el body; test con `text()` colgado.
- [x] Tests de jobs: `waitForJob` (`src/jobs.ts:29-48`) timeout/failed/
      cancelled y tool `job_status` sin ningún test (el fake siempre
      completa, `test/fakes.ts:360-375`). Usar el `sleep` inyectado (`:13`).
- [x] Correlación: `httpError()` descarta `x-request-id` (`adminClient.ts:327-337`)
      y `logger.ts:3-4` no emite timestamp (espejar `tools/utils/logger.mjs:41-46`,
      siempre stderr: stdout es el protocolo).

### Aceptación de la Fase 1.5

```bash
# en clon fresco:
HUSKY=0 npm ci
npm run mcp:validate
npm test
npm run lint
```

Los `[x]` de la checklist de Fase 1 solo se marcan cuando esto esté verde
en limpio; la evidencia (salidas + conteo de `npm audit`) va en la fila
del plan 296. Fuera de esta fase, por diseño: contrato de tipos generado
(plan 306 de la Auditoría 14), ingest de imagen (plan 308), y todo el
dominio de precios de las fases siguientes.

### Resultado de ejecución Fase 1.5 (2026-12-26)

- **Commits**: `59b03733` (alta del workspace, cobertura, CI, env/guardrails) y
  `17ee5e78` (guardas de tools, correctness del cliente, validador de imágenes
  y tests).
- **A. Alta del workspace**:
  - Lock verificado con `HUSKY=0 npm ci` en worktree limpio: 3 workspaces,
    `@modelcontextprotocol/sdk@1.32.2`, TypeScript `6.0.3` (root) +
    `7.0.2` (admin/MCP). `zod@4.6.7` es la única copia directa/workspace;
    `miniflare@5.20261217.1` (wrangler) anida su pin exacto `zod@4.6.6`,
    excepción transitiva documentada que no se fuerza con override.
    Se añadió `@vitest/coverage-v8` al workspace MCP (diff de lock: 1 línea).
  - `data/history.json` en `.gitignore`; `canonical-tree.mjs` exige también
    `admin/business-mcp` trackeado (test actualizado con fallo de ambos
    árboles); `ci.yml` suma `unit-tests-mcp` al `needs`/`check_job`/`summary`
    de `verify`; `admin.yml` corre el job MCP con `--coverage`.
  - Cobertura del workspace: `test:coverage` + umbrales `77/66/70/80`
    (logrado 82,80% stmts / 71,96% branches / 75,80% functions / 85,30% lines
    −5); pierna `mcp:test:coverage` en `test:coverage` raíz.
  - `lint-staged` ignora `admin/business-mcp/**` en los patrones genéricos; el
    override de MCP tiene aliases de CWD raíz; `.env.example` documenta las 8
    variables `EBANO_*`; `env-surface.contract.test.js` escanea
    `admin/business-mcp/src` y detecta lecturas por parámetro `env` inyectado
    (sonda negativa rojo→verde).
- **B. Guardas de seguridad**:
  - `git_push_pending` rechaza `main`/`master` igual que `publish`; test de
    éxito movido a rama de trabajo + test explícito de rechazo en ambas.
  - `product_delete` sin `force`: exige `is_archived` y `confirm`; schema/
    descripción/README/tests actualizados (force ya no aparece en tools).
  - Validadores de imagen rechazan `..` y `\` en admin
    (`shared/schemas/product.ts`), `tools/utils/product-contract.js` y MCP
    (`src/tools/catalog.ts`), con tests de schema/parity/contrato/MCP. Plan 298
    no había endurecido estos campos, así que se aplicó en los tres.
- **C. Correctness del cliente**:
  - `product_history` usa `slice(0, limit)` sobre el orden descendente del
    server; test con 3 entradas y orden exacto.
  - `ProductBulkApplyResponse` con campos opcionales/`deduplicated`; apply
    maneja replay deduplicado sin crash y test dedicado.
  - Timeout cubre también `response.text()`: `raceWithAbort` durante fetch,
    error body y parse body; test con `text()` colgado y test de timer limpiado.
  - Tests de `waitForJob` (completed/failed/cancelled/timeout con `sleep`
    inyectado) y de `job_status` (por id y listado activo).
  - `httpError` conserva `x-request-id` como `details.request_id`; logger MCP
    emite JSON con timestamp ISO siempre a stderr (stdout intacto), con test.
- **Verificación (worktree limpio)**: `HUSKY=0 npm ci` exit 0;
  `npm run mcp:validate` exit 0 (lint/typecheck/tests 65/build);
  `npm run mcp:test:coverage` exit 0; `npm run build:fast` exit 0;
  `npm test` exit 0 (root **94/646**, admin **133/1075**, MCP **7/65**);
  `npm run lint` exit 0; `npm run typecheck` exit 0;
  `npm run test:coverage` exit 0; `npm run mcp:build` exit 0;
  `npm audit --omit=dev` **0 vulnerabilities**.
- **Pendiente del plan**: Fases 2–4 (dominio de precios/UI, scraper Líder,
  pulido); el plan sigue `IN PROGRESS`.
