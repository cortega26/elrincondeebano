# Plan 302: Payload CSS/font medido — reglas home-entry fuera del CSS global y Fraunces instanciada a los pesos usados

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- astro-poc/src/styles/storefront-refinement.css astro-poc/src/styles/global.css astro-poc/src/layouts/BaseLayout.astro astro-poc/src/pages/index.astro assets/fonts/fonts.css tools/fetch-fonts.mjs`

## Status

- **Priority**: P2
- **Effort**: M (Step 2 es investigación con gate)
- **Risk**: MED (Step 2 cambia render de headings; Node 24.x obligatorio para el toolchain)
- **Depends on**: none (si el 300 ya corrió, mejor: las mediciones de build parten de assets estabilizados)
- **Category**: perf
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

El revamp de diciembre dejó dos costos medibles en cada primera visita:
(1) las reglas `.home-entry*` del refinamiento viven en la hoja compartida
global y matchean CERO elementos fuera de la home (~7,6 KB minificados /
~2,1 KB gzip por página no-home); (2) se sirve la fuente variable
Fraunces completa (67.304 B, ejes opsz 9–144 y wght 100–900) para tres
usos discretos (600/700), descubierta recién tras el round-trip de
`fonts.css`: el `h1` — el LCP — renderiza en serif de fallback hasta el
swap. Ambos fixes son quirúrgicos y medibles contra el gate de
Lighthouse existente; ninguno reabre la discusión cerrada del plan 270
(unificación de la hoja base: otro objeto, otra evidencia).

## Current state

- `astro-poc/src/layouts/BaseLayout.astro:4` importa `storefront-refinement.css` globalmente; `:82` no precarga ninguna fuente; `:94` carga `fonts.css` como stylesheet bloqueante separada.
- `astro-poc/src/styles/storefront-refinement.css` (1.008 líneas tras el revamp; era 418): el bloque `.home-entry*` arranca en `:182` e incluye el concierge de `:300`. Cuidado: `.home-layout*` NO se mueve — lo usa también `combos.astro:46`. Medido en la auditoría sobre el dist: 73 reglas `.home-entry` ≈ 7.612 B min / ~2.094 B gzip matcheando nada en `/impresiones/`; la hoja compartida construida mide 230.116 B raw / 35.257 B gzip. La home ya carga su propio CSS de página (`dist/_astro/index.*.css`): mover el bloque ahí no agrega request en la home.
- `assets/fonts/fonts.css:3` declara `font-weight: 500 700` pero el archivo (67.304 B) trae los ejes completos (medido con fontTools: `opsz` 9–144, `wght` 100–900, con `gvar`). Usos discretos: `storefront-refinement.css:57,108` (`--font-display`, headings/marca 600/700) y `ProductDetail.astro:387`. Instancias estáticas medidas ~18,4 KB c/u: dos (600/700, un opsz) ≈ 37 KB vs 67 KB. El costo es perder el eje óptico continuo: hay que medirlo, no asumirlo (gate Lighthouse, `docs/architecture/ENGINEERING_PRIORITIES.md:37`: LCP > 2,5 s = señal de regresión).
- Precedente a respetar: plan 270 midió OTRA partición (CSS solo-catálogo) y la rechazó bajo el gate de 5 KB gzip. Este plan no la reabre: mueve únicamente reglas con match cero fuera de la home, con medición antes/después en el PR.

## Commands you will need

| Purpose          | Command                                         | Provenance | Expected on success                 |
| ---------------- | ----------------------------------------------- | ---------- | ----------------------------------- |
| Install          | `HUSKY=0 npm ci`                                | declared   | exit 0                              |
| Build            | `npm run build:fast`                            | declared   | exit 0                              |
| Lighthouse       | `npm run lighthouse:audit`                      | declared   | reporte sin regresión de LCP > gate |
| Tipos/lint astro | `npm run typecheck:astro && npm run lint:astro` | declared   | exit 0                              |

## Scope

**In scope**:

- `astro-poc/src/styles/storefront-refinement.css` (extraer el bloque `.home-entry*`)
- `astro-poc/src/pages/index.astro` (recibir el bloque como estilos de página, conservando orden de cascada)
- `astro-poc/src/layouts/BaseLayout.astro` (solo el preload condicional del Step 2, si aplica)
- `assets/fonts/fonts.css` + archivos de fuente generados y `tools/fetch-fonts.mjs` (solo si el Step 2 se aprueba y queda parametrizado; ver STOP)

**Out of scope**:

- Fusionar `storefront-refinement.css` en `global.css` (deuda de cascada real pero con riesgo visual: diferido, ver Maintenance) y cualquier otra partición de hojas del plan 270.
- Cambiar Archivo (34.928 B) o el sistema tipográfico/colores del revamp.
- El CSS del admin (otra hoja, otro plan futuro si se mide).

## Git workflow

- Branch: `advisor/302-css-font-payload`.
- Commits por step: `perf(css): move home-entry rules to the home page sheet (plan 302)`, `perf/fonts: instance Fraunces to used weights (plan 302)` (segundo solo si el gate pasa).

## Steps

### Step 0: Baseline medido

Build limpio; anota: bytes (raw/gzip) de la hoja CSS compartida del dist, y `lighthouse:audit` de home y una ficha de producto (números base en el PR). Confirma con `grep` en el HTML construido de `/impresiones/` que no hay clases `home-`.

### Step 1: `.home-entry*` a la hoja de la home

1. Mueve SOLO las reglas `.home-entry*` (incl. el bloque del concierge) desde `storefront-refinement.css` a los estilos de página de `index.astro`, conservando su orden relativo. NO muevas `.home-layout*`.
2. Verifica paridad visual de la home (screenshot o comparación del CSS compilado: las reglas son las mismas, solo cambió el archivo) y que ninguna otra página referencie las clases movidas (`grep -r "home-entry" astro-poc/src --include="*.astro"` ⇒ solo index).

**Verify**: build; la hoja compartida baja ≥ ~1.500 B gzip contra el Step 0 y el CSS de la home las contiene (grep en dist); Lighthouse home sin regresión; E2E de home verde (`PLAYWRIGHT_SKIP_BUILD=1 npx playwright test -c playwright.astro.config.ts test/e2e-astro/mobile-home-ux.spec.ts` o el spec de home vigente que localices).

### Step 2: Fraunces a instancias discretas (con gate de salida)

1. Instancia/subsetea con `fonttools varLib.instancer` (verifica disponibilidad; si la herramienta no está en el entorno, STOP — no agregues tooling binario ad-hoc): pesos 600 y 700, UN `opsz` fijo (elige el que mejor aproxime el render actual a tamaños de heading, probablemente 144 o el default del rango usado; justifica con la comparación). Genera los archivos estáticos y actualiza `fonts.css` con los `@font-face` correspondientes (mismos `font-family`/nombres que consume el CSS actual).
2. Compara render: screenshots home + ficha antes/después a igual viewport. Si el heading chico se ve degradado de forma visible, STOP y reporta — el ahorro no justifica regresión tipográfica; en ese caso el entregable de este step es el reporte (mediciones + screenshots) y el plan cierra solo con el Step 1.
3. Si pasa: agrega `<link rel="preload" as="font" type="font/woff2" crossorigin>` para la Fraunces SOLO en páginas home/producto (patrón condicional del layout, sin preload en páginas de contenido), y re-corre Lighthouse: exige LCP home/producto dentro del ruido (sin regresión > señal de `ENGINEERING_PRIORITIES.md:37`) y un primer-paint del heading sin fallback visible en la corrida registrada.
4. Actualiza `tools/fetch-fonts.mjs` SOLO si puede reproducir las instancias desde la fuente variable de forma determinista (comando documentado en el propio tool); si no, deja constancia en el PR de que los estáticos son artefacto generado con comando reproducible anotado en `assets/fonts/` (README chico o comentario en `fonts.css`). Un asset binario sin receta reproducible es deuda: si no hay receta, STOP en el punto 2 del step.

**Verify**: `fonts.css` nuevo pesa ≤ ~40 KB total Fraunces; Lighthouse sin regresión; screenshots comparados adjuntos al PR.

## Test plan

- Sin tests nuevos de lógica; regresión = E2E de home/producto + Lighthouse + inspección visual registrada.
- Si existe suite que pinee tamaños de CSS/fuentes (contratos de build), actualízala con las medidas nuevas y anota los valores.

## Done criteria

- [ ] Hoja compartida: −≥1.500 B gzip medidos antes/después (tabla en el PR); `.home-entry` solo en el CSS de la home
- [ ] Fraunces ≤ ~40 KB instanciada con receta reproducible, o Step 2 cerrado como investigado con evidencia (screenshots/mediciones) y sin cambios de fuentes
- [ ] Lighthouse home + producto sin regresión de LCP atribuible; typecheck/lint astro verdes
- [ ] Fila 302 en `plans/README.md` declarando la rama tomada en el Step 2

## STOP conditions

- `fonttools` no disponible o la instanciación no reproduce el render a tamaños chicos (Step 2.2): entregable = reporte, sin tocar fuentes.
- Mover `.home-entry*` altera la cascada de la home (reglas que ganaban por orden ahora pierden): ajusta especificidad/orden dentro de la hoja de la home; si aun así cambia el visual, STOP y reporta el diff.
- Las mediciones del Step 0 no reproducen el ahorro (~2 KB gzip): el Step 1 no se justifica bajo el precedente del plan 270 — STOP y repórtalo con tus números.

## Maintenance notes

- La hoja de página de la home es el lugar de las reglas exclusivas de la home; futuras features de la home no vuelven a la hoja global.
- **Deferred:** fundir `storefront-refinement.css` (1.008 líneas) en `global.css` (3.347) — hay 43 selectores en ambos archivos: resolverlo exige auditoría visual componente por componente (fuera del valor de este plan); reabrir cuando un revamp toque ambas hojas a la vez.
- Revisar en el PR: que `fonts.css` siga siendo la ÚNICA puerta de las `@font-face` (convención del repo) y que el preload no se emita en páginas de contenido.
