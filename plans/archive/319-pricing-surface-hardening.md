# Plan 319 — Endurecimiento acotado de la superficie de precios privados

> **Executor instructions**: Auditoría adversarial acotada de la superficie que
> entregó el plan 296 (Fases 2–4a): datos privados en `data/.pricing/`, 15
> rutas `/api/v1/pricing/*`, saga de ofertas, gate de publish, CSV y tools MCP.
> No reabre 3b/4b ni reemplaza un `/improve deep` completo.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW (cambios acotados y reversibles en export CSV, permisos y
  guardrail; sin cambios de contrato ni de schema)
- **Depends on**: plan 296 Fases 2–4a
- **Category**: security / privacy
- **Planned at**: commit `94c78964`, 2026-12-28
- **Estado**: DONE — 2026-12-28 (`a36973c8`)

## Hallazgos verificados (2026-12-28)

1. **Inyección de fórmulas en CSV privado (MEDIO)**: `exportPricingCsv`
   (`shared/pricing-csv.ts`) cita comillas/comas pero no neutraliza celdas que
   empiezan con `=`, `+`, `-`, `@`, tab o CR; el export de catálogo ya tiene
   ese guard (plan 184). Notas, `competitor_name/url` o `unit` (futuro scraper)
   podrían ejecutarse al abrir el export en una planilla. Fix: prefijo `'` en
   celdas con introductor de fórmula (mismo criterio que export de catálogo).
2. **Permisos de `data/.pricing/` (BAJO)**: `PricingRepository.save` crea el
   directorio con `0700` y hace `chmod 0600` al archivo, pero si el directorio
   o el archivo/backups ya existían con modo laxo (p. ej. copia manual), no se
   re-endurecen; un backup renombrado hereda el modo previo. Fix: endurecer
   directorio (`0700`), archivo y backups `pricing.json.backup_*` (`0600`) en
   cada guardado (best-effort POSIX).
3. **Guardrail de copias generadas (BAJO)**: `pricingPrivacy.test.ts` escanea
   `data/product_data.json`, backups locales y schemas, pero no las copias
   generadas del storefront (`astro-poc/src/data/products.json`,
   `public/data/product_data.json`) si existen. Fix: extender el escaneo a esas
   copias cuando estén presentes.
4. **Sin hallazgos críticos**: authz/clases de `ROUTE_POLICY` (lectura vs
   mutación, remoto exige credencial), `Cache-Control: no-store`, gate de
   publish (preview/POST/programadas, fail-closed), saga/outbox y errores sin
   costos revisados; se conservan sus tests como red.

## Steps

- [ ] Neutralizar fórmulas en `exportPricingCsv` + test de celdas maliciosas
      (sin romper el round-trip CSV existente).
- [ ] Endurecer permisos de directorio/archivo/backups en `PricingRepository` + test con directorio/archivo laxos preexistentes (POSIX).
- [ ] Extender `pricingPrivacy.test.ts` a copias generadas del storefront.
- [ ] Verificar con `admin:test` (foco pricing), `lint`, `typecheck`, `lint:md`,
      `check:plans` y guardrails.

## Done criteria

- Tests nuevos demuestran el guard de fórmulas, permisos `0700/0600` y escaneo
  de copias generadas; suites existentes verdes; sin cambios de schema/API.

## Rollback

`git revert <sha>` del commit de implementación; sin migraciones ni datos.
