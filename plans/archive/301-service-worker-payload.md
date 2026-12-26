# Plan 301: Service worker sin lastre — fuera el icono de 469 KB del precache y revalidación con gate temporal

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- service-worker.js astro-poc/public/service-worker.js astro-poc/scripts/sync-data.mjs test/swCache.test.js test/swRegistration.test.js tools/guardrails/sw-cache-bump.mjs`

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: MED (todo cambio de SW lleva bump de `CACHE_CONFIG.version`, que resetea cachés de clientes; por eso el gate temporal en vez de tocar la estrategia)
- **Depends on**: none
- **Category**: perf
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

La instalación del SW precachea ~990 KB antes de ser útil, incluyendo
`icon-512.png` (469.133 B) que solo necesita el prompt de instalación
PWA — que lo trae del manifest, no del precache. Y cada hit de caché
fresco dispara una revalidación en background (fetch + re-put con clone
del body) aunque el asset esté dentro de su ventana de frescura de
24 h–30 días: en cada visita repetida el navegador re-descarga ~54
imágenes y assets ya probados frescos. Son dos gastos medidos con fix
acotado y sin tocar la estrategia de caché (ADR 0006 / plan 294).

## Current state

- `service-worker.js:19-29` — `staticAssets` de precache incluye `/`, `/index.html`, `icon-192.png` (77.397 B) e `icon-512.png` (469.133 B). El install los trae vía `addTimestamp` (`:104`).
- **NO tocar `/` ni `/index.html`**: son claves de caché distintas y `/index.html` es el fallback offline secundario (`:306` `caches.match('/index.html')`, plan 294). La "duplicación" es deliberada; quitarla rompe el fallback.
- `service-worker.js:393-394` — en hit fresco se llama siempre `revalidateAssetInBackground(event, cache, req, type)`; `:352-365` hace `fetch(req)` + clone + `cache.put` sin chequeo temporal. Busca en el archivo el mecanismo `sw-timestamp` (la auditoría lo cita como existente para la edad del asset cacheado): si existe, el gate se apoya en él; si no existe, crea la ventana con el timestamp que ya se estampa al cachear — lee el archivo completo antes de decidir (Step 0).
- Fuente canónica: raíz `service-worker.js` (`package.json:5` `"main"`; tests la requieren, `test/swCache.test.js:3`). `astro-poc/scripts/sync-data.mjs:33` copia a `public/` en build. **La copia pública versionada ya fue evaluada y rechazada como hallazgo en la Auditoría 10** (`plans/README.md:640`: "sync-data.mjs lo copia en build; byte-idénticos") y el plan 294 agregó guarda de igualdad byte a byte: NO la destrackees ni la ignores en este plan; edita solo la raíz y deja que el sync/guard hagan su trabajo, commiteando ambas copias idénticas como siempre.
- `CACHE_CONFIG.version` (`:6`, hoy `'2026-12-05-sw-refactor'`): todo cambio de precache/revalidación lleva bump (`<fecha>-<slug>`), patrón de la casa; la tabla de versiones vivas del ADR 0006 se actualiza en el plan 309 (docs), no acá.

## Commands you will need

| Purpose       | Command                                                                                                  | Provenance | Expected on success                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| Install       | `HUSKY=0 npm ci`                                                                                         | declared   | exit 0                                                                    |
| SW tests      | `npx vitest run test/swCache.test.js test/swRegistration.test.js` (ajusta a los nombres reales con grep) | declared   | verde                                                                     |
| Guard SW bump | `npm run guardrails`                                                                                     | declared   | exit 0                                                                    |
| Build         | `npm run build:fast`                                                                                     | declared   | exit 0; `diff service-worker.js astro-poc/public/service-worker.js` vacío |

## Scope

**In scope**:

- `service-worker.js` (+ su copia sincronizada `astro-poc/public/service-worker.js`, byte-idéntica)
- Tests del SW en `test/` (los que pinean precache/revalidación)

**Out of scope**:

- Tocar la lista más allá de sacar `icon-512.png del precache` (el icono sigue en el manifest y en disco); sacar `/` o `/index.html` (ver Current state).
- Destrackear la copia pública (decisión Auditoría 10, no reabrir).
- Cambiar duraciones de frescura (`CACHE_CONFIG.duration`) o la estrategia stale-while-revalidate de navegaciones HTML (plan 294).

## Git workflow

- Branch: `advisor/301-service-worker-payload`.
- Commits: `perf(sw): drop icon-512 from precache (plan 301)`, `perf(sw): time-gate background revalidation (plan 301)`.

## Steps

### Step 0: Leer el SW completo y ubicar los tests

Lee `service-worker.js` entero (512 líneas) y los tests que pinean `staticAssets` y revalidación. Baseline de esos tests en verde. Si el mecanismo de timestamp para assets cacheados no existe, diseña el gate reutilizando lo que haya (estampa al cachear) y anota tu hallazgo en el PR antes de seguir; si no hay forma sin tocar el formato de caché más allá de un bump, el bump ya va en este plan, así que es aceptable — decláralo.

### Step 1: Fuera `icon-512.png` del precache

Quita `'/assets/images/web/icon-512.png'` de `staticAssets`. El archivo sigue existiendo (manifest PWA e install prompt lo consumen desde disco/CDN, no desde el precache del SW). Actualiza cualquier test que pinee la lista exacta. Bump de versión: `CACHE_CONFIG.version = '<hoy>-sw-precache-trim'` y los cuatro prefijos derivados (siguen el mismo slug, patrón vigente).

**Verify**: tests SW verdes; `grep -n "icon-512" service-worker.js` → 0 en `staticAssets` (puede seguir referenciado en comentarios: mejor 0 total); build + `diff` entre copias vacío (tras el sync de build, commitea ambas).

### Step 2: Gate temporal para la revalidación en background

En el hit fresco (`:393-394`): solo llama `revalidateAssetInBackground` si la edad del asset cacheado supera ~1 h (usa el timestamp existente o el que agregues en el Step 0); dentro de la hora, servir de caché sin fetch. El camino de navegación HTML (plan 294) no cambia.

Test nuevo/actualizado en el suite del SW: hit fresco con timestamp reciente ⇒ NO hay fetch de revalidación; hit con timestamp viejo ⇒ sí revalida. Si los tests actuales pinean "siempre revalida", actualízalos con el nuevo contrato y anota el cambio.

**Verify**: tests SW verdes (rojo→verde demostrable con el timestamp); `npm run guardrails` exit 0 (el guard de bump exige el cambio de versión contra `origin/main`: commitea el bump en el mismo commit que el cambio de conducta o el guard falla en CI — verifica localmente con el rango que use `tools/guardrails/sw-cache-bump.mjs`).

## Test plan

- Actualizados: lista de precache sin icon-512; revalidación gateada por edad (reciente no, viejo sí).
- Existentes: fallback offline (`/index.html`, plan 294) y navegación por ruta siguen verdes SIN cambios — son tu regresión principal.

## Done criteria

- [x] `icon-512.png` fuera de `staticAssets`; precache medido baja ~469 KB (anota el total antes/después en el PR)
- [x] Hit fresco < ~1 h: cero fetches de revalidación (test); hit viejo: revalida (test)
- [x] `CACHE_CONFIG.version` nuevo en ambos archivos; copias byte-idénticas tras build
- [x] Tests SW + guardrails verdes; fila 301 en `plans/README.md`

## Resultado de ejecución (2026-12-25)

- **Step 0**: `service-worker.js` ya estampa `sw-timestamp` al cachear vía
  `addTimestamp`, así que el gate se apoya en ese header sin rediseñar el
  formato de caché. Baseline de tests SW: 40/40 verde.
- **Step 1 (`ecee664a`)**: fuera `/assets/images/web/icon-512.png` de
  `CACHE_CONFIG.staticAssets`; bump de `version` y los 4 prefijos a
  `2026-12-25-sw-precache-trim`. Precache medido sobre `astro-poc/dist`
  sumando `staticAssets`: **1.270.114 → 800.981 B** (**−469.133 B**,
  −36,9%). `icon-512.png` sigue en `app.webmanifest`,
  `astro-poc/public/app.webmanifest` y en disco; `service-worker.js` sin
  referencias a `icon-512`. Test de install actualizado (icon-512 no
  precacheado; icon-192 sí).
- **Step 2 (`e9c18e92`)**: `CACHE_CONFIG.revalidation.interval = 1 h` y
  `isRevalidationDue(response)` sobre `sw-timestamp`; `handleAssetRequest`
  solo llama `revalidateAssetInBackground` si la entrada fresca supera la
  ventana. Navegación HTML (plan 294) y frescura (`CACHE_CONFIG.duration`)
  sin cambios. Tests: hit reciente ⇒ 0 fetch; hit >1 h ⇒ revalida en
  background y actualiza caché; test de cobertura actualizado al timestamp
  viejo dentro de frescura; unit test del helper. Suite SW focalizada:
  **41/41** verde.
- **Verificación final**: `npm run validate` exit 0 (root **94/644**,
  admin **133/1075**, MCP **5/52**, build, `check:plans`,
  `guardrails:assets` 0 huérfanos / 1606 refs) y `npm run guardrails` OK
  (incluido `sw-cache-bump`); `service-worker.js` y
  `astro-poc/public/service-worker.js` byte-idénticos tras `build`/`npm run
  validate`.

## STOP conditions

- El gate temporal exige información que el SW no guarda ni puede guardar sin rediseño del formato de caché más allá del bump ya planeado: STOP y reporta el diseño que haría falta.
- Algún test pineando el fallback offline o la navegación por ruta se rompe por el bump: el bump es parte del contrato (plan 294 lo hizo igual); si el test pineaba la versión literal, actualízalo — eso no es STOP, es el cambio esperado.

## Maintenance notes

- Regla: el precache contiene solo lo que la app necesita para estar útil offline en la primera carga; assets de instalación (iconos grandes) viven en el manifest.
- **Deferred:** nada en esta superficie. La conveniencia de versionar la copia pública ya está decidida (Auditoría 10) y no se reabre.
