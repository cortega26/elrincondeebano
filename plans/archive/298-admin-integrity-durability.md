# Plan 298: Integridad y durabilidad del admin — sync que no envenena, stores atómicos, git fail-closed, job-id durable y purge-undo honesto

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice.

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- admin/content-manager/src/server/services/syncService.ts admin/content-manager/src/server/services/changeSetApplier.ts admin/content-manager/src/server/services/persistentIdempotencyStore.ts admin/content-manager/src/server/repositories/historyRepository.ts admin/content-manager/src/server/repositories/productRepository.ts admin/content-manager/src/server/adapters/gitAdapter.ts admin/content-manager/src/server/routes/publication.ts admin/content-manager/src/server/services/jobRunner.ts admin/content-manager/src/server/services/syncQueueRepository.ts`

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW–MED (cada step es reversible; el de stores cambia fallos antes tragados por errores visibles)
- **Depends on**: none — ejecutable desde `main` sin el workspace MCP (el MCP hereda estas garantías; conviene antes del commit de la Fase 1.5 del plan 296)
- **Category**: bug
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)
- **Estado**: DONE — 2026-12-25 (`96665a40`, `811ca77f`, `965f6b75`, `6474ae0f`, `9d6c79a8`)

## Why this matters

Son las garantías sobre las que se apoya todo lo demás (UI, MCP del plan
296, publicaciones programadas) y hoy tres de ellas son falsas: un sync
pull puede persistir un producto inválido y dejar el catálogo ilegible
hasta reparación manual; los stores de idempotencia e historia se
reescriben en el lugar — un crash a mitad de escritura destruye la
evidencia de recovery de purges y de publicaciones; y un `git status`
que falla se reporta como árbol limpio, habilitando pulls/pushes sobre
un estado desconocido. Sumado: las publicaciones recuperadas al boot
corren bajo un job-id nuevo, así que cancelarlas por su id durable no
hace nada, y sus errores de git filtran paths absolutos y stderr crudo a
las respuestas de jobs.

## Current state

- **Sync pull** (`services/syncService.ts:347-360`): la rama de producto existente muta `existing` campo a campo (`:348-358`) y recién ahí devuelve `productSchema.safeParse(existing).success`. Si falla, el objeto YA quedó mutado en el catálogo en memoria. El caller (`:298-317`) cuenta `applied` solo sobre éxitos pero escribe el catálogo entero si `applied > 0`, y `repositories/productRepository.ts:160` (`writeCatalog` → `writer.write(data, ...)`) no valida schema. La próxima `loadCatalog()` (`:108`, safeParse) lanza: admin y build rotos hasta reparación manual. La rama de producto NUEVO sí valida antes de pushear (`:365-374`) — el patrón correcto ya existe en el mismo archivo. El comentario `:333-335` afirma "a poisoned remote snapshot can never corrupt the canonical catalog (plan 086)": hoy es falso para productos existentes.
- **Stores** (`services/persistentIdempotencyStore.ts:54-57`): `persist()` = `writeFileSync` directo sobre `data/idempotency.json`, errores tragados en silencio. `load()` (`:68` en adelante): archivo corrupto ⇒ `unlinkSync` y store vacío. `repositories/historyRepository.ts:43`: `load()` devuelve `[]` ante cualquier falla de parse; `:55` `append()` reescribe el archivo entero en el lugar. `routes/publication.ts:285` usa `idempotencyStore.has(job_id)` como evidencia de commit en crash-recovery: si el store se perdió, la clasificación miente. Ya existe escritura atómica en la casa: `repositories/syncQueueRepository.ts:118` (localiza su helper/import antes de tocar nada).
- **Git fail-open** (`adapters/gitAdapter.ts:174` en `getChanges()`): si `status()` falla, sustituye `{staged:[],unstaged:[],untracked:[],ahead:0,behind:0,hasConflicts:false}` y `dirty:false`. Los gates confían en eso: `routes/publication.ts:407` (`POST /git/pull` solo mira `dirty`/`hasConflicts` ⇒ rebase sobre árbol desconocido) y `:453` (`push-pending` mira `ahead > 0` ⇒ "nada que pushar" falso). Nota: `branch` también degrada a `'?'` (`:170`), lo que importa a cualquier guarda de rama protegida aguas arriba.
- **Boot-recovery job-id** (`routes/publication.ts:345`): al arrancar, las entradas due reclamadas se disparan con `jobRunner.schedule(...)`, que acuña id nuevo (`services/jobRunner.ts:48`). El re-arm de futuras (`:262`) usa correctamente `scheduleAt(..., entry.job_id)`. `checkCancel`/`updateProgress` (`:103`) buscan `getJob(entry.job_id)` — nunca matchea el job de boot; el cancel (`:652`) remueve la entry durable por el id nuevo, que no existe ahí: la entry queda `firing` y el próximo boot la resuelve como `crash_mid_publication` pese a un cancel limpio.
- **Errores de jobs sin scrub**: `services/jobRunner.ts:196` guarda el mensaje crudo; `routes/publication.ts:182-186,436,462` embeben stderr de git; `adapters/gitAdapter.ts:98-104` devuelve stderr verbatim. Los caminos ya scrubbed: `services/previewBuild.ts:105-118` y `services/doctor.ts:27-34` vía `scrubSensitiveText` (truncado). `GET /jobs/:id` devuelve `job.error` (`publication.ts:608-618`) tal cual.
- **Purge-undo (verificar alcanzabilidad primero)**: `services/changeSetApplier.ts:129` registra `before = {...product}` completo (incl. `rev`, `order`, `field_last_modified`); `buildInverseChangeSet` (`:241`) lo esparce en el `data` del create inverso; el applier rechaza claves server-owned con `INVALID_OP_FIELD` (`:66-71`, permitidas = `EDITABLE_PRODUCT_FIELDS` `:17`) ⇒ aplicar el inverso siempre 422. Además el op inverso no trae `product_id` y `buildRedoChangeSet` (`:318`) indexa revisiones por `product_id` ⇒ redo cae a rev pre-purge. PERO: la ruta `DELETE /products/:id` (`routes/historyRoutes.ts:90-140`) crea el change-set, lo aplica y solo hace `history.append` — nunca `changeSets.save` (el repo llega como `void changeSets` en `:20`). Verificado en la auditoría: falta determinar si `POST /change-sets` (routes/changeSetRoutes.ts:93 guarda) acepta ops `purge` creadas por cliente, único camino que haría alcanzable el undo.

## Commands you will need

| Purpose         | Command                   | Provenance | Expected on success  |
| --------------- | ------------------------- | ---------- | -------------------- |
| Install         | `HUSKY=0 npm ci`          | declared   | exit 0               |
| Admin tests     | `npm run admin:test`      | declared   | verde (conteo: ~920) |
| Admin typecheck | `npm run admin:typecheck` | declared   | exit 0               |
| Admin lint      | `npm run admin:lint`      | declared   | exit 0               |

## Scope

**In scope**:

- `admin/content-manager/src/server/services/syncService.ts`
- `admin/content-manager/src/server/services/changeSetApplier.ts`
- `admin/content-manager/src/server/services/persistentIdempotencyStore.ts`
- `admin/content-manager/src/server/repositories/historyRepository.ts`
- `admin/content-manager/src/server/adapters/gitAdapter.ts`
- `admin/content-manager/src/server/routes/publication.ts` (solo gates de pull/push-pending, firing de boot-recovery y scrub de errores de job)
- `admin/content-manager/src/server/services/jobRunner.ts` (solo el punto donde se guarda `error`, si ahí vive el choke point)
- Tests existentes de esas piezas en `admin/content-manager/test/**` + tests nuevos listados en el PR

**Out of scope**:

- Cambiar la semántica de sync (qué snapshots se aceptan) o el contrato de `writeCatalog` para otros callers: el fix es validar-candidato-en-merge, no blindar cada write (eso sería otro plan).
- Persistir o no los change-sets de purge de `DELETE /products/:id` como decisión de producto: este plan determina alcanzabilidad y deja el código honesto en ambos mundos (Step 5); cambiar el delete para que persista es decisión del dueño vía `plans/README.md`.
- Cualquier tool del MCP (Fase 1.5 del plan 296 consume estos fixes; no los duplica).

## Git workflow

- Branch: `advisor/298-admin-integrity-durability`.
- Un commit por step: `fix(admin): sync pull never persists schema-invalid products (plan 298)`, `fix(admin): atomic idempotency and history stores (plan 298)`, `fix(admin): fail closed when git status fails (plan 298)`, `fix(admin): boot-recovered publications keep their durable job id (plan 298)`, `fix(admin): scrub job errors and resolve purge undo (plan 298)`.

## Steps

### Step 0: Baseline y mapa de tests

`npm run admin:test` verde. Localiza con grep los suites de syncService, changeSetApplier, persistentIdempotencyStore/historyRepository, gitAdapter y publication recovery; úsalos como patrón. Confirma las líneas citadas (drift = STOP).

### Step 1: Sync pull — validar candidato, asignar solo en éxito

En la rama existente de `mergeSnapshotIntoCatalog` (`syncService.ts:347-361`): clona el producto (`structuredClone(existing)`), aplica los campos y `rev` sobre el CLON, valida con `productSchema.safeParse(clone)`; si pasa, `Object.assign(existing, clone)` y `return true`; si no, no tocar `existing` y `return false`. El caller conserva su semántica actual (fallo reportado, el resto aplica, una sola escritura).

Test nuevo (patrón: suite existente de sync): un pull con un snapshot inválido (p. ej. `price` como string o `discount > price` si el schema lo prohíbe — usa una violación real del schema) + uno válido. Assert: el inválido queda intacto en disco tras `pullOnce`, el válido aplicado, `failedApply === 1`.

**Verify**: test rojo antes / verde después; `npm run admin:test` verde.

### Step 2: Stores atómicos con cuarentena, no unlink

- Ambos stores escriben vía el writer atómico que ya usa `syncQueueRepository.ts:118` (tmp + rename; localiza el helper exacto e impórtalo, no inventes otro).
- `persistentIdempotencyStore.persist()`: ante error de escritura, loguea (logger del módulo) en vez de tragar — pero NO cambies la firma pública `set()` sin contar callers antes (STOP si son más de los evidentes en `productRepository`/`publication`).
- Carga corrupta: renombrar el archivo a `<nombre>.corrupt-<timestamp>` (cuarentena) + log, en vez de `unlinkSync`; arrancar vacío sigue siendo la conducta, pero la evidencia queda recuperable a mano.
- `historyRepository.load()`: misma cuarentena ante parse inválido, en vez de `[]` silencioso.

Tests: fixture de archivo truncado ⇒ tras load, el original está en cuarentena y el store opera; escritura interrumpida simulada (writer que falla a mitad) ⇒ el archivo previo sigue parseando.

**Verify**: tests nuevos verdes; suite admin verde. Si algún test previo dependía del unlink silencioso, actualízalo y anota el cambio de conducta en el PR.

### Step 3: `git status` fail-closed

- `getChanges()` expone el fallo en vez de inventar limpieza: agrega `status_error: string | null` al resultado (aditivo; `null` en éxito) con el mensaje recortado del error de `status()`. No cambies los campos existentes en éxito.
- `routes/publication.ts`: en `POST /git/pull` y en push-pending, si `status_error` ⇒ `502` con código estable (sigue el patrón de errores del archivo) ANTES de los gates actuales. El status que consume la UI muestra estado desconocido, no limpio.
- Grep de otros consumidores de `getChanges()` en el server: actualiza los que deciden (no los que solo muestran) y lista cada uno en el PR.

Test con fault injection (adapter fake cuyo `status` falla): pull y push-pending responden 502 y no ejecutan git; status exhibe `status_error`.

**Verify**: tests nuevos verdes; `npm run admin:test` verde.

### Step 4: Boot-recovery bajo el job-id durable

En `publication.ts:345`, dispara las entries reclamadas con su `claimed.job_id` reutilizando el camino probado del re-arm (`scheduleAt('publication', fn, <pasado>, entry.job_id)` — verifica la firma en `jobRunner.ts` antes; si `scheduleAt` exige futuro, usa `new Date(0)` o agrega parámetro de id opcional a `schedule`, lo que toque menos callers).

Test de recovery (patrón: suite de publication/recovery existente): entry due `pending` pre-cargada ⇒ tras boot, `getJob(entry.job_id)` existe; cancelarla remueve la entry durable (al reiniciar, no aparece como `crash_mid_publication`).

**Verify**: test rojo antes / verde después; suite admin verde.

### Step 5: Scrub de errores de job + purge-undo según alcanzabilidad

1. **Scrub**: encuentra el choke point donde el error queda guardado en el job (`jobRunner.ts:196` o el catch de publication) y pasa el texto por `scrubSensitiveText(msg, repoRoot)` truncado, espejando `previewBuild.ts:105-118`. Test de contrato: git fake que falla con un error conteniendo el path absoluto del repo temporal ⇒ `job.error` no contiene ese path; el status y el prefijo estable del error se conservan.
2. **Purge-undo**: determina si `POST /change-sets` acepta ops `purge` de cliente y las persiste (`changeSetRoutes.ts:93`).
   - Si NO es alcanzable: borra la rama `purge` de `buildInverseChangeSet` y su mapeo en redo como código muerto, y fija con un test que `DELETE /products/:id` no deja change-set undoable (documenta en el test por qué).
   - Si SÍ es alcanzable: proyecta `before` sobre `EDITABLE_PRODUCT_FIELDS` (+ defaults que el create normal aplica) al construir el create inverso, agrega `product_id` al op inverso, y test round-trip apply purge → undo → redo.

**Verify**: suite admin verde; el PR declara cuál rama se tomó y con qué evidencia de alcanzabilidad.

## Test plan

- Nuevos: sync pull inválido+válido (Step 1); truncado/cuarentena en ambos stores (2); git status fallido en pull/push-pending (1–2); recovery con job-id durable + cancel (1); scrub de path en error de job (1); purge-undo según rama tomada (1).
- Patrón: suites existentes de cada pieza (ver Step 0); repos temporales como en los integration tests actuales.

## Done criteria

- [x] Pull con snapshot inválido: disco sin el producto mutado (test); comentario plan 086 vuelve a ser cierto
- [x] Ningún `writeFileSync` directo sobre `idempotency.json`/`history.json`; corrupto ⇒ cuarentena, nunca unlink silencioso
- [x] `getChanges` expone `status_error`; pull/push-pending ⇒ 502 ante status fallido (tests)
- [x] Entry due recuperada en boot responde en `getJob(entry.job_id)` y su cancel limpia la entry durable (test)
- [x] `job.error` sin paths absolutos del repo (test); rama purge-undo resuelta (fix o borrado pinneado)
- [x] `npm run admin:test` + `admin:typecheck` + `admin:lint` verdes; fila 298 en `plans/README.md`

## Resultado de ejecución (2026-12-25)

- Step 1 (`96665a40`): `mergeSnapshotIntoCatalog` valida sobre un clon y sólo asigna si pasa; test
  mixto inválido+valid demuestra que el producto existente no se muta y el archivo sigue cargando.
- Step 2 (`811ca77f`): `PersistentIdempotencyStore` y `HistoryRepository` escriben con
  `writeJsonFileAtomic` (tmp+rename, `maxBackups: 0`) y cuarentenan archivos corruptos con
  `quarantineCorruptFile` (`<archivo>.corrupt-<timestamp>`), con log; tests de cuarentena y de
  escritura interrumpida que preserva el archivo previo.
- Step 3 (`965f6b75`): `getChanges()` expone `status_error` (recortado a 500); `/git/pull` y
  `/git/push-pending` responden 502 `GIT_STATUS_UNAVAILABLE` antes de los gates; `/git/status`
  devuelve el campo y la UI muestra «Estado desconocido» / bloquea «Sincronizar tienda».
- Step 4 (`6474ae0f`): las entries due reclamadas en boot usan `scheduleAt(..., claimed.job_id)`;
  test con job bloqueado verifica `getJob(job_id)` y que cancelar elimina la entry durable sin
  `crash_mid_publication` al reiniciar.
- Step 5 (`9d6c79a8`): errores de jobs de publicación pasan por `scrubSensitiveText` antes de
  guardarse (job y outbox); purge-undo **es alcanzable** vía `POST /change-sets` y se corrigió:
  el create inverso proyecta sólo `EDITABLE_PRODUCT_FIELDS` + defaults y agrega `product_id`, con
  test round-trip purge → undo → redo.
- Verificación: `npm run admin:test` (133 archivos, 1075 tests) + `admin:typecheck` +
  `admin:lint` (0 errores) + `admin:build` verdes.
- STOP condition reportada: `syncAdapter` no está configurado en este checkout (no existe
  `data/sync-config.json`); el fix de sync igual aplica y queda cubierto con el fake remote de
  integración.
- **Deferred (registrados en DEFERRALS):** persistir el change-set del purge de
  `DELETE /products/:id` para habilitar undo desde la UI (decisión de producto); blindar
  `writeCatalog` con validación de schema para todos los writers (reabrir si aparece otro caller).

## STOP conditions

- `syncAdapter` no está configurado en ningún despliegue conocido (sin `api_base`): el fix igual aplica (la garantía no debe depender del config), pero repórtalo como cambio de prioridad, no lo saltees en silencio.
- El writer atómico de `syncQueueRepository.ts:118` no es reutilizable fuera de su módulo sin romper su contrato: repórtalo en vez de copiar-pegar another writer.
- Hacer visibles los errores de `persist()` rompe callers que asumen fire-and-forget (lo verás en tests): detente y lista los callers afectados.

## Maintenance notes

- Regla: ningún store durable nuevo escribe en el lugar; todo write es tmp+rename y toda carga corrupta va a cuarentena con log. `publication.ts` confía en `idempotencyStore.has()` como evidencia: este plan protege esa evidencia.
- Revisar en el PR: que el clon del Step 1 preserve campos no incluídos en el snapshot (el merge es parcial por diseño) y que `status_error` no se filtre como campo de dominio a la UI.
- **Deferred:** persistir el change-set del purge de `DELETE /products/:id` para habilitar undo desde la UI — decisión de producto del dueño; si se aprueba, se construye sobre la rama honesta que este plan deje.
- **Deferred:** blindar `writeCatalog` con validación schema para TODOS los writers — tras este plan el único camino que mutaba sin validar quedó cerrado; reabrir si aparece otro caller que escriba catálogos armados a mano.
