# 317 — Content Manager: Categorías, Subcategorías, Grupos y Vitrina usables y correctos

**Estado:** DONE — 2026-12-24 (`67505b64`, `8e45ce50`, `a0741d5e`)
**Prioridad:** P1 (UX diaria del operador + correctitud de mutaciones de taxonomía)
**Esfuerzo:** M
**Depende de:** 316 (integridad clave producto → categoría)
**Revisión adversarial:** advisor `ses_d55695296ffe4QtpLjcfOaUK66` — «AJUSTAR: no ejecutar como un solo cambio»; se divide en 3 commits reversibles.

## Objetivo

Hacer que el Content Manager (`admin/content-manager/`) sea realmente útil e intuitivo para
gestionar categorías, subcategorías, grupos de navegación y la Vitrina (combos/destacados), y
corregir los defectos de correctitud detectados en la auditoría de esas pantallas y sus rutas.

El storefront no cambia: sigue consumiendo `data/category_registry.json` y
`astro-poc/src/data/storefront-experience.json` en build. No hay migración de datos ni cambio
de esquema persistido.

## Hallazgos que justifican el plan

Verificados contra el árbol actual:

1. `CategoriesPage.tsx` es CRUD crudo con estilos inline y fuentes diminutas: etiquetas
   `display_name:`, `slug:`, `key:`, `id:`, `nav_group:`, `sort_order:`; usa `window.prompt` /
   `window.confirm` para borrar/reasignar/editar grupos; cualquier error de acción reemplaza
   toda la página; el alta de categoría **descarta** `description`, `active`, `nav_group` y
   `sort_order` (solo envía `{id, key, slug}`); el formulario de subcategoría no explica
   `product_key` ni tiene `description`, y al editar reenvía `id`.
2. No existe UI de reordenamiento aunque el backend ya tiene
   `POST /categories/reorder` y `POST /categories/:id/subcategories/reorder`; el cliente
   (`src/web/api/categories.ts`) no expone esos métodos.
3. `GET /categories` no informa uso por productos, así que la UI no puede advertir antes de
   borrar/reasignar (el servidor sigue siendo la autoridad).
4. Backend:
   - `POST /categories` mapea cualquier fallo del servicio a 409 (incluido `VALIDATION_ERROR`).
   - `PATCH /nav-groups/:id` hace casts crudos de `display_name`/`active`/`sort_order`.
   - `PATCH .../subcategories/:subId` hace spread de todo el body (permite cambiar `id` y
     campos desconocidos).
   - `DELETE /categories/:id` muta `product_data.json` **antes** de validar la revisión
     (stale) y antes de verificar que la categoría exista; un 422 por destino inválido o un
     409 stale pueden dejar productos ya movidos. El borrado programa el OG con `id` crudo en
     vez de `slug` (p. ej. id `e`, slug `electronicos`).
   - `create`/`edit`/`upsert` no validan que `nav_group` exista; `upsert` (undo/redo) no
     revisa colisiones de `key`/`slug` al reemplazar por `id`.
   - El validador del build exige `display_name.default` no vacío y `nav_group` existente.
     Las escrituras del admin deben acercarse sin romper fixtures históricos de lectura.
5. `BundlesPage.tsx` (Vitrina) comparte un solo flag `dirty` entre combos y destacados
   (guardar uno limpia el otro); «Nuevo combo» / «Crear primer combo» y quitar un destacado
   no marcan cambios; carga productos con `limit: 200` fijo; muestra claves crudas de
   categoría en el selector/checkboxes; usa `window.confirm`.

## Alcance dividido en 3 commits reversibles

### Commit 1 — Correctitud backend + tests (`fix(admin): correctitud de mutaciones de categorías`)

- `POST /categories`: `VALIDATION_ERROR` → 422; conflicto → 409.
- `CategoryService.create` / `upsert`: `display_name.default` no vacío obligatorio al crear o
  restaurar; `nav_group` no vacío debe existir en `registry.nav_groups` (vacío/omitido = «Sin
  grupo»). `edit`: si llega `display_name` debe ser no vacío; `nav_group` debe existir;
  permitir limpiar `nav_group` con `''`.
- `upsert`: colisiones de `key` y `slug` excluyen el mismo `id`; cualquier otro registro que
  las use produce `CONFLICT`. Se evalúa sobre el registro clonado (batch secuencial); un lote
  fallido no deja escrituras ni cache mutada.
- `PATCH /nav-groups/:id`: validación zod de `display_name` (objeto con `default` no vacío),
  `active` booleano, `sort_order` entero; 400 con `VALIDATION_ERROR` si algo no calza.
- `POST /nav-groups`: mapeo `VALIDATION_ERROR` → 422; sigue rechazando duplicados con 409.
- `PATCH .../subcategories/:subId`: whitelist de campos (`title`, `product_key`, `slug`,
  `description`, `order`, `enabled`); `id` distinto al de la ruta → 400; `id` igual se ignora;
  campos desconocidos → 400; valida el resultado con `subcategorySchema`.
- `DELETE /categories/:id` preflight estricto **sin tocar productos**:
  1. categoría destino del borrado existe → si no, 404;
  2. `reassign_to` (si viene y es distinto del id) existe → si no, 422
     `REASSIGN_TARGET_NOT_FOUND`;
  3. revisión de registro (`base_revision`) vigente → si no, 409;
  4. si no hay reasignación y hay productos usando la clave, 409 `CATEGORY_IN_USE`;
  5. recién entonces actualiza productos (reasignando a la clave de la categoría destino) y
     borra en el registro. El OG de borrado usa `doomed.slug || doomed.key`.
  - Atomicidad: los archivos de catálogo y registro tienen locks separados. La escritura de
    productos ocurre primero para que un fallo del registro deje productos apuntando a una
    categoría existente (nunca colgando). Un fallo de registro posterior se resuelve con
    reintento idempotente de la misma operación; no se finge transacción entre archivos. Esta
    condición queda documentada en el código y cubierta por test.
- `GET /categories`: agrega `product_counts: Record<categoryId, number>` calculado
  best-effort desde el catálogo con `countProductsUsingKey` (clave = `category.key`, insensible
  a mayúsculas/espacios). Si el catálogo no se puede leer, `product_counts: {}` y 200.
  Actualiza `openapi.ts`, `CategoryResponse` y regenera `openapi.d.ts` con
  `npm run codegen:openapi`. La UI solo lo usa como advertencia; el servidor sigue validando.
- Tests: integración de preflight (404/422/409 sin modificar `product_data.json`), stale con
  reasignación, reintento idempotente, OG delete por slug, `POST /categories` 422,
  `nav_group` desconocido y «Sin grupo», `PATCH /nav-groups` inválido, `PATCH` subcategoría
  `id`/campos desconocidos, conflictos de reemplazo en `upsert` (servicio + ruta batch), y
  `product_counts` (0, match insensible, fallo de catálogo tolerado). Tests existentes que
  crean registros sin `display_name` se actualizan solo donde el nuevo contrato de escritura
  lo exige (lectura de fixtures históricos sigue permitida).

### Commit 2 — Reconstrucción UX de `CategoriesPage` + cliente (`feat(admin): categorías y grupos usables`)

- Reemplaza el CRUD crudo por el sistema Cuaderno de Despacho: `cm-page-header`, `cm-card`,
  `cm-section`, `cm-table-wrap`/`cm-table`, `cm-form`, `cm-form-grid`, `cm-field`,
  `cm-filter-bar`, `Drawer`, `Modal`, `Badge`, `EmptyState`, `Feedback`, `Icon`,
  `TableSkeleton`.
- Copy en español chileno natural; nunca muestra etiquetas técnicas (`display_name:`, etc.)
  como texto de campo. Ayudas breves en campos sensibles (`key` es la relación con productos y
  no debe cambiarse en uso; `product_key` de subcategoría).
- Alta/edición de categoría en `Drawer` con: nombre visible (obligatorio, auto-slug y auto-key
  con `foldAccents` mientras estén vacíos), identificador (solo editable al crear; al editar
  se muestra como dato fijo), slug, grupo de navegación (`<select>` con grupos reales + «Sin
  grupo»), descripción, orden y estado activo. El alta envía todos los campos; la edición
  envía solo los campos editables y jamás `id`/`key`.
- Tabla de categorías: búsqueda insensible a acentos (`foldAccents`) sobre nombre/clave/slug y
  también nombres de subcategorías/grupos; filtro de estado; `Expandir todo` / `Colapsar
todo`; columnas legibles (nombre, clave/slug como dato secundario, grupo con nombre real,
  productos, orden, estado, acciones); indicador de uso `product_counts` en fila; controles
  Subir/Bajar que llaman a `reorderCategories` (solo con lista completa sin filtros, mismo
  criterio que productos) y reordenamiento de subcategorías con `reorderSubcategories`.
- Subcategorías dentro de la fila expandida (`td[colSpan]` único, preservando el selector E2E
  `tbody tr:not(:has(td[colspan]))`): búsqueda/lista con título, `product_key` explicado,
  slug, orden, activa, editar/eliminar con `Modal` de confirmación.
- Eliminar categoría con `Modal` accesible: muestra el nombre real, cantidad de productos y
  subcategorías; si está en uso permite elegir categoría destino (lista real con conteo) o
  explica que primero debe reasignar; nunca `window.prompt`. Mensajes de éxito preservados:
  `Categoría eliminada ✓` y `Categoría eliminada, productos reasignados a <nombre> ✓` (el test
  puede verificar el nombre visible; se conserva el contrato de texto con el id/nombre elegido
  documentado en tests).
- Grupos de navegación: alta/edición vía `Drawer` (id solo al crear, nombre, orden, activo),
  eliminación con `Modal` (explica si tiene categorías y cuántas), reordenar si se expone
  sort_order; nada de `window.prompt/confirm`.
- Errores: `Feedback` inline; un error de acción **no** reemplaza la página ni borra la
  tabla; error de carga inicial ofrece `Reintentar` en la sección sin perder `cm-page-header`.
  Mantiene texto `La categoría cambió; recarga y reintenta` + botón `Reintentar` en 409.
- Undo/redo: conserva exactamente el stack en `sessionStorage` (`CATEGORY_UNDO_KEY`/
  `CATEGORY_REDO_KEY`), botones `↩ Deshacer categoría` / `↪ Rehacer categoría` y semantics de
  ops batch (`delete`/`upsert`), incluidos conflictos de undo (409 → aviso y recarga). El
  snapshot de edición sigue guardando `next` para redo.
- Cliente: `reorderCategories(orderedIds, baseRevision)` y
  `reorderSubcategories(categoryId, orderedIds, baseRevision)` en `src/web/api/categories.ts` +
  fachada `ContentManagerClient`; tipos completos de `createCategory`
  (`description?`, `active?`, `nav_group?`, `sort_order?`, `display_name?`) y
  `createSubcategory` (`description?`, `order?`, `enabled?`); códigos de OpenAPI ya declarados.
- CSS: estilos mínimos y reutilizables en `global.css` solo si el sistema existente no cubre
  un detalle (p. ej. celda expandida, lista de subcategorías, aviso de uso).
- Preserva contratos: `role="main"`, `aria-label="Categorías"`, `aria-label="Grupos de
navegación"`, `role="alert"`, `role="status"` presentes literalmente en
  `CategoriesPage.tsx`; headings `Categorías (N)`, `Grupos (N)`, `Subcategorías (N)`;
  `Buscar categoría`, `Filtrar por estado`, `Expandir todo`, `Colapsar todo`; tabla accesible
  `Categorías`; E2E scope sigue viendo 3 filas top-level.
- Actualiza `test/web/categoriesPage.test.tsx`, `categoriesMutations.test.tsx`,
  `categoriesUndo.test.tsx`, `harness.tsx` (mocks nuevos) y añade cobertura de: alta con todos
  los campos, búsqueda con acentos, apertura de drawer/modal con teclado/foco, reasignación
  vía modal, reorder, error de acción sin perder la tabla, advertencia de uso, edición de
  grupo con orden/activo, subcategoría con descripción y sin `id` en PATCH.

### Commit 3 — Vitrina (`BundlesPage`) (`fix(admin): Vitrina sin pérdida de cambios y con nombres reales`)

- Separa `bundlesDirty` y `featuredDirty`; cada sección guarda y limpia solo su flag.
- Marca `bundlesDirty` al crear combo (header y `Crear primer combo`/vacío) y
  `featuredDirty` al quitar destacado; sigue marcando en editar/duplicar/mover/agregar/quitar
  ítem/cambiar checkboxes.
- Carga todos los productos relevantes paginando (`limit` máximo del API, `page` incremental
  hasta `total` o hasta un tope determinista documentado) en vez de asumir 200; muestra
  categorías por nombre visible (`display_name.default` o clave si faltara) y las compara sin
  distinguir mayúsculas, guardando la clave cruda que espera el storefront.
- Reemplaza `window.confirm` por `Modal` accesible para eliminar combo; limpia estilos inline
  obvios con el sistema de diseño sin romper selectores existentes.
- Conserva textos/roles esperados por `bundlesPage.test.tsx`: `Título del combo 1`,
  `Precio del combo 1`, `ID del combo 1`, `Duplicar`, `Guardar combos`,
  `Bundles guardados`, `Destacados guardados`, `No hay combos.`, `Crear primer combo`,
  `role="alert"` en error de carga.
- Tests nuevos/actualizados: guardar combos no limpia `destacados` sucios y viceversa; crear
  combo/ vacío y quitar destacado habilitan guardar; paginación de productos; nombres de
  categoría; modal de borrado.

## Invariantes / STOP conditions

- Ninguna operación puede dejar productos apuntando a una categoría inexistente (clave).
- Un rechazo de preflight (404/422/409 de revisión) no modifica `product_data.json` ni
  `category_registry.json`.
- Precedencia DELETE: existencia → destino reasignación → revisión stale → uso/mutación (los
  tests existentes de 404 y 422 con revisión stale se preservan).
- El API no acepta escrituras con nombre vacío ni `nav_group` desconocido; «Sin grupo»
  (vacío/omitido) sí se acepta.
- Undo/redo conserva claves de `sessionStorage`, formas de snapshot y operaciones batch; un
  undo que ahora choque por clave/slug ocupada devuelve 409 y la UI lo explica.
- E2E scope (`Expandir todo`, tabla `Categorías`, filas top-level, `Buscar categoría`,
  `Filtrar por estado`) y smoke (`h1` contiene `Categorías`) siguen pasando.
- OpenAPI + `openapi.d.ts` frescos (`npm run codegen:openapi`).

## Fuera de alcance

- No se toca el storefront ni el formato de `data/category_registry.json` /
  `storefront-experience.json`.
- No se implementa undo/redo para grupos ni subcategorías (solo categorías, como hoy).
- No se agrega reasignación automática de productos al deshacer un borrado con reasignación
  (limitación documentada existente).
- No se reemplaza `window.confirm` de otras pantallas (solo Categorías y Vitrina).

## Verificación

Resultado (2026-12-24):

- `npm run admin:test` — 132 archivos, 1037 tests verdes (incluye contrato,
  integración, web y los nuevos casos de Categorías y Vitrina).
- `npm run admin:typecheck`, `npm run admin:lint` (0 errores) y
  `npm run admin:build` — verdes.
- E2E con `PLAYWRIGHT_SKIP_BUILD=1`: `content-manager-smoke.spec.ts` (15/15) y
  `playwright.scope.config.ts` / `scope.spec.ts` (17/17) — verdes.
- `node tools/check-plan-archive.mjs` y `npm run guardrails:assets` — verdes.

Pasos ejecutados según el plan original:

1. `cd admin/content-manager && npx vitest run test/contract/categoryService.test.ts test/contract/a11ySourceContract.test.ts test/contract/openapi.test.ts test/integration/categoryMutationApi.test.ts test/integration/categoryKeyIntegrity.test.ts test/integration/categoryConcurrency.test.ts test/integration/subcategoryBundles.test.ts test/web/categoriesPage.test.tsx test/web/categoriesMutations.test.tsx test/web/categoriesUndo.test.tsx test/web/bundlesPage.test.tsx`
2. `npm run admin:typecheck`, `npm run admin:lint`, `npm run admin:build`, `npm run admin:test`.
3. E2E foco con `PLAYWRIGHT_SKIP_BUILD=1`: smoke + scope
   (`content-manager-smoke.spec.ts`, `scope.spec.ts`).
4. `node tools/check-plan-archive.mjs` + `npm run guardrails:assets`.

## Rollback

Tres commits independientes sobre `main`; revertir en orden inverso con `git revert <sha>`:
Commit 3 (Vitrina) → Commit 2 (UI Categorías) → Commit 1 (backend). Sin migraciones ni
cambios de datos, cada revert es limpio. El contrato de respuesta `product_counts` es aditivo
y opcional para el cliente.

## Deferred

- Alinear el resto de las escrituras históricas para exigir `display_name` también en
  lectura/registros legacy (hoy solo se exige en creación/restauración y no vacío en edición).
- Undo/redo para grupos de navegación y subcategorías.
- Transacción compartida entre `product_data.json` y `category_registry.json` (hoy lock
  separado + reintento idempotente documentado).
