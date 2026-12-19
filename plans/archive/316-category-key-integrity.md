# Plan 316: Integridad producto → categoría — ninguna operación del admin puede dejar el catálogo apuntando a una clave inexistente

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado. STOP
> conditions: detente y reporta, no improvises. Al terminar, actualiza
> la fila en `plans/README.md` y, al marcar DONE, `git mv` este archivo
> a `plans/archive/` en el mismo commit.

> **Drift check (run first)**: `git diff --stat HEAD -- admin/content-manager/src/domain/categories/categoryService.ts admin/content-manager/src/server/routes/categoryCrudRoutes.ts admin/content-manager/src/server/adapters/validationAdapter.ts`

## Status

- **State**: DONE — 2026-12-19 (`b42f1f2d`)
- **Priority**: P1 (un deploy roto no se ve hasta que el sitio no se actualiza)
- **Effort**: S
- **Risk**: LOW — solo agrega rechazos y una validación previa; no cambia datos.
- **Depends on**: none
- **Category**: admin/integrity
- **Planned at**: commit `b98202b9`, 2026-12-19

## Incidente (2026-12-19)

El operador «creó» la categoría Frutos Secos desde el Content Manager. En
realidad **editó in situ** la categoría `SnacksDulces` (mismo `id`
`snacksdulces`, grupo y descripción) y le cambió `key`/`slug`. Los 10
productos de galletas/dulces siguieron con `category: "SnacksDulces"`.

La publicación del admin validó cada archivo por separado, hizo commit y push
(`b98202b9`). En CI, `sync-data` falló con `references unknown category
"SnacksDulces"`: fallaron «Deploy static content to Pages», «Continuous
Integration», «Verify catalog build artifacts» y «Admin Tools CI». El sitio en
vivo se quedó en la versión del 13-dic y Frutos Secos nunca apareció.

## Causas raíz

1. **Se podía crear el estado inválido.** `CategoryService.edit` y
   `PATCH /categories/:id` aceptaban cambiar `key` sin mirar los productos, y
   la UI de edición exponía el campo.
2. **La publicación no cruzaba archivos.** `runAllValidations` valida
   productos, categorías y storefront por separado; la comprobación cruzada
   (`tools/validate-category-registry.js`) existía pero solo la corría el
   build, después del push.
3. **Mismo defecto en borrado y reasignación.** `DELETE /categories/:id`, el
   borrado por lote y la reasignación comparaban/escribían el **id** de la
   categoría, pero los productos referencian la **clave** (`id: snacksdulces`
   ≠ `key: SnacksDulces`): una categoría en uso podía borrarse. Los fixtures de
   `categoryMutationApi.test.ts` usaban `category: 'cat1'` (el id) y por eso
   nunca lo detectaron.
4. `ValidationAdapter.runTool` devolvía `stderr ?? message`; las herramientas
   del repo escriben por stdout, así que un fallo se veía como un error vacío.

## Fix (tres capas)

| Capa            | Qué                                                                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prevenir        | `edit(…, productsUsingKey)` rechaza cambiar `key` con productos usándola (409, también en `upsert` por lote/undo). La UI deja de ofrecer `key` al editar. |
| Publicación     | `runAllValidations` corre `validate-category-registry.js` como paso `category-references`, antes de cualquier paso que escriba y antes del commit/push.   |
| Pre-commit      | `lint-staged`: `data/{product_data,category_registry}.json` → `node tools/validate-category-registry.js` (cubre commits manuales).                        |
| Borrado/reasign | Uso y reasignación por **clave** (`productsUsingKey`, case-insensitive como el build).                                                                    |

## Datos reparados

- `SnacksDulces` restaurada tal cual estaba (`id snacksdulces`).
- `FrutosSecos` creada aparte (`id frutossecos`, grupo `snacks`, orden 25).
- `npm run categories:sync` regeneró `data/categories.json`.

## Verify

- `cd admin/content-manager && npx vitest run` — 1005 tests; nuevos:
  `integration/categoryKeyIntegrity.test.ts` (10), 3 en
  `contract/validationAdapter.test.ts`.
- `node tools/validate-category-registry.js` ⇒ OK (205 productos, 24 categorías).
- `npm run typecheck`, `npx vitest run` (root, 634) y `npm run build` ⇒ verdes.
- Hook: romper `FrutosSecos.key` en el registro y `git add` + `npx lint-staged`
  ⇒ falla con «references unknown category».

## Maintenance notes

- Regla: `product.category` = **clave** de la categoría, comparada sin
  distinguir mayúsculas (`normalizeCategoryKey`). Nunca el `id`.
- Renombrar una categoría de verdad exige crear la nueva y reasignar productos
  (DELETE con `reassign_to`), no editar la clave.
- **Deferred:** `mediaRelocation.ts` (plan 097) mueve fotos al cambiar la
  categoría de un producto, pero usa la clave cruda como carpeta
  (`assets/images/<Clave>/`), que no coincide con la convención real
  (`mediaPlacement.ts`, plan 315). Hoy no mueve nada porque ninguna carpeta
  real coincide; unificarlas es un plan aparte.
- **Deferred:** que `ProductService.create/edit` rechace una `category` que no
  esté en el registro (hoy solo lo atrapa la validación de publicación).
