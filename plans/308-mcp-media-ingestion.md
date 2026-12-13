# Plan 308: Crear productos con foto desde el MCP — upload de bytes por la ruta canónica del admin, sin inventar pipelines

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- admin/business-mcp/src/tools/catalog.ts admin/business-mcp/src/adminClient.ts admin/content-manager/src/server/routes/mediaUploadRoutes.ts admin/content-manager/src/server/services/mediaJobs.ts tools/sync-avif-assets.js docs/architecture/CATALOG_OPS.md`

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED (superficie nueva de escritura de archivos; la mitigación es delegar TODO al pipeline existente, no escribir variantes a mano)
- **Depends on**: Fase 1.5 del plan 296 (MCP commiteado), plan 307 para la constancia de la decisión q50/q60 si allí se registró (si no, este plan la registra en su Step 1)
- **Category**: direction
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)

## Why this matters

Un agente con el MCP puede crear un producto pero no puede darle foto por
ningún camino sancionado: las tools aceptan solo paths preexistentes bajo
`assets/images/`, y no hay forma de colocar bytes. La foto real termina
hecha a mano o con un workflow ad-hoc de permisos de escritura — el
patrón exacto que el PR #526 dejó como anti-ejemplo y que los planes
295/296 buscaban extinguir. Crear productos con foto es además la tarea
de catálogo más frecuente del operador. El admin ya tiene la ruta
correcta (upload con sniffing de magic bytes + generación canónica de
variantes): falta solo que el MCP la alcance y que se decida una vez la
calidad AVIF (q50 del sync de build vs q60 del upload).

## Current state

- `admin/business-mcp/src/tools/catalog.ts:15-16,45-46,58-59` — `product_create`/`product_update` aceptan solo paths que ya existen bajo `assets/images/` (regex); ningún parámetro trae bytes.
- `admin/business-mcp/src/adminClient.ts:56-85` — el cliente expone métodos de producto/git/publicación; cero método de media/upload.
- La ruta canónica ya existe: `admin/content-manager/src/server/routes/mediaUploadRoutes.ts:9,69,122` — `POST /media/upload` con sniffing por magic bytes — y la generación AVIF canónica en `admin/content-manager/src/server/services/mediaJobs.ts:55` (q60).
- La otra calidad: `tools/sync-avif-assets.js:64` genera en build a q50. La pregunta quedó abierta en `docs/architecture/CATALOG_OPS.md:81-97,119-121` (q50 vs q60 sin decidir; URL ingestion diferida a un "Plan C" con allowlist, `:130-131`).
- El fallo que motiva todo: PR #526 tuvo que crear un workflow one-off con permisos de escritura para subir UNA foto (`CATALOG_OPS.md:19-21`).

## Commands you will need

| Purpose       | Command                | Provenance | Expected on success |
| ------------- | ---------------------- | ---------- | ------------------- |
| MCP validate  | `npm run mcp:validate` | declared   | exit 0              |
| Admin tests   | `npm run admin:test`   | declared   | verde               |
| Lint imágenes | `npm run lint:images`  | declared   | exit 0              |

## Scope

**In scope**:

- `admin/business-mcp/src/adminClient.ts` (método cliente de upload)
- `admin/business-mcp/src/tools/catalog.ts` (tool(s) de imagen; ver diseño en Step 2)
- `admin/business-mcp/test/**` (fake + tests)
- `docs/architecture/CATALOG_OPS.md` (solo la nota de decisión de calidad del Step 1, si aún no se registró)

**Out of scope**:

- Ingesta por URL con allowlist de dominios (Plan C del spike): NO se construye acá. Si el operador la quiere, es plan nuevo con su propio análisis SSRF (allowlist, tope de tamaño, timeout, magic bytes — checklist ya escrita en `CATALOG_OPS.md:89-95`).
- Cambiar la calidad del sync de build (q50) en `tools/sync-avif-assets.js`: este plan canoniza el UPLOAD a la calidad que decida el Step 1 y deja el sync como estaba, con la divergencia documentada, salvo que la decisión sea explícitamente unificar (entonces el cambio de constante va en ESTE plan con su regeneración, declarado en el PR).
- Generar variantes desde el MCP: el MCP sube bytes; las variantes las produce el pipeline del admin como siempre.

## Git workflow

- Branch: `advisor/308-mcp-media-ingestion`.
- Commits: `feat(mcp): upload product image bytes via admin media route (plan 308)` (+ `docs: record AVIF quality decision (plan 308)` si el Step 1 la registra acá).

## Steps

### Step 0: Leer el contrato real de upload

Lee `mediaUploadRoutes.ts` entero: método, content-type esperado (multipart vs raw/json base64), límites de tamaño, respuesta (¿devuelve el path final? ¿genera variantes síncrono o vía job?). El diseño del Step 2 se adapta a ESE contrato, no al revés. Baseline: `mcp:validate` + `admin:test` verdes.

### Step 1: Decidir q50 vs q60 una vez, con números

1. Toma una foto real del catálogo y genera su variante con ambas calidades (los comandos ya existen en los dos pipelines; q50 vía el sync de build sobre una copia, q60 vía el job de media o su constante).
2. Tabla de bytes por ancho en el PR. Formula al dueño la decisión de una línea ("canónico: q60 del admin" recomendado por ser el camino de upload, o "q50" si el ahorro manda).
3. Registra la decisión (y el porqué) en `CATALOG_OPS.md` como nota fechada. Si el dueño no responde: adopta q60 (el pipeline por el que van a pasar los uploads de este plan) y decláralo como default reversible en la nota — la divergencia build/upload queda documentada en vez de oculta.

**Verify**: nota en CATALOG_OPS con tabla de tamaños; sin decisión registrada, STOP.

### Step 2: Tool de imagen en el MCP (diseño cerrado)

- Nueva tool `product_image_upload`: inputs `filename` (string, validado: basename sin path separators, extensión de imagen permitida por el patrón de la casa) y `content_base64` (string) con tope de tamaño ANTES de decodificar (tope espejo del de la ruta admin; si la ruta admin rechaza, el error se propaga tal cual vía el cliente).
- El handler REQUIERE writes (`requireWrites`, mismo guard que create/update) y delega en `AdminClient.uploadMedia(bytes, filename)` → la ruta admin del Step 0. Devuelve el path resultante tal como lo responda el server (no lo derives en el cliente).
- `product_create`/`product_update` NO cambian: referencian el path devuelto, que ya pasa sus regex. El flujo documentado en la descripción de ambas tools: primero `product_image_upload`, después crear/actualizar con ese path.
- Errores: tipo no-imagen (magic bytes del server) y oversize se propagan como el error tipado del cliente; el MCP no reintenta uploads (bytes grandes + retry ciego = duplicados; el path devuelto es idempotente por contenido/nombre según el server — verifica en el Step 0 y documéntalo en la descripción de la tool).

**Verify**: `grep -n "image_upload\|uploadMedia" admin/business-mcp/src/adminClient.ts admin/business-mcp/src/tools/catalog.ts` con hits en ambos; typecheck/lint MCP verdes.

### Step 3: Tests con el fake extendido

- `FakeAdmin` gana `uploadMedia` que registra los bytes recibidos y devuelve un path bajo `assets/images/`.
- Casos: upload feliz ⇒ path devuelto usable por `product_create` en el mismo test (flujo completo con el fake); base64 corrupto ⇒ error de validación sin llamar al admin; filename con traversales (`../x.png`) ⇒ rechazo en el MCP; writes deshabilitadas ⇒ `requireWrites` bloquea antes de decodificar.
- Un test de integración NO va acá: la ruta admin ya está cubierta por sus propios tests de media; declararlo en el PR.

**Verify**: `npm run mcp:test` verde con los casos nuevos; `npm run admin:test` sin cambios (no tocaste el server).

## Test plan

- Nuevos: flujo upload→create con fake, rechazos (base64, traversal, writes off).
- Existentes: suites MCP y de media del admin como red.

## Done criteria

- [ ] `product_image_upload` + `AdminClient.uploadMedia` delegando a la ruta admin; cero generación de variantes en el MCP
- [ ] Decisión q50/q60 registrada con tabla de tamaños en `CATALOG_OPS.md`
- [ ] Tests de los 4 casos del Step 3 verdes; `mcp:validate` + `lint:images` exit 0
- [ ] La ingesta por URL queda explícitamente fuera (sin código de fetch URL en el diff: `grep -rn "fetch(" admin/business-mcp/src/tools/catalog.ts` sin hits nuevos de URL remota)
- [ ] Fila 308 en `plans/README.md`

## STOP conditions

- La ruta admin de upload exigiera multipart que el cliente actual no puede emitir con su transporte JSON sin refactor mayor: STOP con el contrato leído y la propuesta mínima — no cablees un segundo transporte a escondidas.
- El server devuelve el path solo tras un job asíncrono: el diseño cambia a "upload + esperar job" reusando `settleJob`; si ese camino no encaja con la tool, STOP y repórtalo antes de improvisar polling propio.

## Maintenance notes

- Regla: el MCP nunca escribe archivos del repo directamente; todo byte entra por el server (único escritor, ADR 0009). Cualquier atajo futuro que lea/escriba el filesystem desde el MCP viola este plan.
- **Deferred:** ingesta por URL (Plan C de CATALOG_OPS): requiere allowlist de dominios aprobada por el dueño + límites de la checklist `:89-95`; no construirla "de paso".
- **Deferred:** unificar q50 (build) con la calidad canónica del upload: se decide post-medición en el Step 1; si se unifica, el cambio de constante en `sync-avif-assets.js:64` + regeneración va en un commit separado y declarado dentro de este plan.
