# 318 — Content Manager: Productos, Conflictos y Medios usables y correctos

**Estado:** DONE — 2026-12-25 (`d78f5236`, `ad55230e`, `ead82b79`, `bab84a42`)
**Prioridad:** P1 (pantalla diaria de Productos + integridad de estados en Conflictos y Medios)
**Esfuerzo:** M
**Depende de:** 317 (Categorías, Subcategorías, Grupos y Vitrina usables)
**Revisión adversarial:** advisor `ses_d52ac63d5ffeYJULM0ZdJEmHNS` — «MODIFICAR y dividir en 4 commits»; dejar fuera History/SyncStoreButton y no pasar Medios a Modal en este plan porque `media-workbench.spec.ts` aserta el diálogo nativo.

## Objetivo

Continuar el endurecimiento y simplificación del Content Manager después del plan 317, ahora en
Productos (la pantalla de uso diario), Conflictos y Medios. Se corrigen defectos de
correctitud verificados contra el código actual y se eliminan fricciones de UX que inducen
errores del operador.

El storefront y el backend no cambian: no hay migración de datos ni de esquema. Todos los
cambios son en `admin/content-manager/src/web/` y sus tests (unitarios y E2E del admin).

## Hallazgos verificados (estado `7a550856`)

1. **Productos — clic simple muerto:** `ProductList` ejecuta `onSelect(product)` y luego
   `onEdit(null as unknown as ProductResponse)` en el `onClick` de la fila (y en Enter de
   fila/tarjeta). `ProductsPage.onEdit` hace `setSelected(null); setEditing(p)` — con `null`
   pisa la selección y no abre nada. El inspector (`ProductInspector`) nunca se abre con clic
   simple ni el teclado.
2. **Productos — errores de guardar/crear invisibles:** `handleSave` / `handleCreate` capturan
   el error y lo escriben en `opError`, que se renderiza en la página **detrás** del `Drawer`.
   `ProductForm.handleSubmit` no tiene `catch`, así que el formulario queda abierto sin feedback.
3. **Productos — formulario:** el resumen de errores muestra claves crudas en inglés (`price:`,
   `image_avif_path:`) y mensajes en inglés del esquema (`Discount (...) cannot exceed price`,
   `image_avif_path is required for raster product images`). Si la categoría guardada no está
   en el registro, el `<select>` muestra la primera opción mientras el estado conserva la clave
   heredada. Guardar una edición sin cambios envía un PATCH vacío y sube `rev` igual.
4. **Productos — feedback crudo:** el guardado en línea informa `price actualizado ✓` /
   `discount actualizado ✓` (inglés). `InlineNumberCell` sólo se abre con doble clic (sin
   teclado), permite valores negativos/no enteros, y Enter + blur puede disparar el guardado dos
   veces. Los `th.is-sortable` sólo responden a clic de mouse (sin botón ni foco).
5. **Productos — flujos nativos y ámbito pisado:** `window.prompt` para duplicar;
   `window.confirm` para archivar/restaurar/purgar; `handleBulkApply` ignora el ámbito elegido
   en el `<select>` y vuelve a preguntar con un `window.confirm` cuyo «Aceptar» significa
   «todos» y «Cancelar» significa «página». La vista previa masiva queda obsoleta al cambiar
   acción/valor/ámbito/filtros/selección; muestra campos y valores crudos (`price`, `true`);
   no valida categoría vacía ni valores numéricos inválidos.
6. **Productos — estado y catálogo:** `duplicar`, `restaurar` y `purgar` no disparan
   `cm-catalog-changed` (el botón «Sincronizar tienda» queda desactualizado). Un error de carga
   posterior a la carga inicial reemplaza toda la pantalla (incluida la tabla) por la vista
   mínima de error. `ProductInspector` muestra la clave cruda de categoría.
7. **Conflictos — error de acción borra la página:** `ConflictsPage` usa un único `error`; si
   falla resolver un campo o reintentar, el `if (error)` devuelve una página mínima y se pierden
   el encabezado y la lista. La resolución `manual` no exige valor. El campo y el estado se
   muestran crudos en inglés y con estilos inline de colores ajenos al sistema.
8. **Medios — selector truncado y polling inseguro:** `options` llama `client.getProducts()`
   sin paginar (`limit` por defecto 50) → con 206 productos el selector «Producto destino»
   muestra sólo los primeros 50. `handleFile` no captura rechazos de red/FileReader ni tiene
   estado de subida. El polling de intents no se limpia al desmontar, no termina si el intent
   desaparece, no captura errores y el batch `run` no poll-ea hasta terminar. La categoría OG
   muestra la clave cruda en vez del nombre visible y los estados/tipos de intent salen en
   inglés.

## Alcance dividido en 4 commits reversibles

### Commit 1 — `fix(admin): Productos sin clics muertos y con errores visibles)`

- `ProductList`:
  - Clic simple de fila y Enter seleccionan el producto y limpian la vista previa (sin
    `onEdit(null)`); doble clic abre la edición. Tarjeta de galería: clic/Enter selecciona.
  - `InlineNumberCell`: control accesible (botón con `aria-label`, Enter/F2 abre edición), sin
    guardar valores vacíos/negativos/no enteros (`min` según campo), sin doble commit
    Enter+blur. Conserva el input `aria-label="Editar valor"` y Enter/Escape.
  - Encabezados ordenables con `<button>` real dentro del `<th>` (`aria-sort` permanece en el
    `th`), operable por teclado.
  - El botón de purge llama directo a `onPurge` (la confirmación pasa a `ProductsPage` en el
    commit 2); no usa `window.confirm`.
  - Preserva `role="row"`, `aria-grabbed`, `draggable`, `scope="col"`, `aria-label="Lista de
productos"` (contrato de código a11y).
- `ProductForm`:
  - Captura errores de `onSave` y los muestra dentro del Drawer con `role="alert"`; traduce al
    español los mensajes conocidos del esquema/servidor (stale, descuento>precio, AVIF
    requerido) y muestra etiquetas legibles en el resumen de errores.
  - Mantiene las opciones reales de categoría; agrega opción de fallback si la categoría del
    producto no está en el registro. Si la edición no tiene cambios, informa «No hay cambios
    para guardar.» sin llamar al API.
- `ProductsPage`:
  - `handleSave` / `handleCreate` propagan el error al formulario (sin `opError` oculto).
  - Feedback inline en español: `Precio actualizado ✓`, `Descuento actualizado ✓`,
    `Stock actualizado ✓`.
  - `notifyCatalogChanged()` en duplicar, restaurar y purgar (además de los existentes).
  - Error de carga inicial con encabezado `Productos` + `role="alert"` + `Reintentar`; si ya hay
    datos, el error de recarga se muestra inline sin borrar la tabla.
  - `ProductInspector` recibe el nombre visible de categoría.
  - La vista previa masiva se invalida al cambiar acción, valor, ámbito, filtros, página o
    selección. Validación previa de la acción masiva (valor numérico finito, porcentaje
    0–100, descuento fijo ≥ 0, delta ≥ −99, categoría obligatoria).
- Tests: clic simple abre inspector; doble clic/Enter abre edición; error de guardar/crear
  visible en el Drawer; feedback inline en español; encabezado accesible; celda inline por
  teclado y con validación; categoría heredada; edición sin cambios; error de recarga conserva
  tabla; invalidación de vista previa; E2E smoke/scope existentes siguen verdes (el E2E de
  `scope.spec.ts` ya acepta `Precio actualizado ✓`).

### Commit 2 — `feat(admin): confirmaciones y edición masiva claras en Productos`

- Nuevo componente de diálogos de producto (o componentes locales en `ProductsPage`):
  - `Duplicar producto`: `Modal` accesible con input de nombre (precargado `${name} (copia)`),
    validación no vacío, `Duplicar producto` / `Cancelar`; reemplaza `window.prompt`.
  - `Archivar producto`, `Restaurar producto`, `Eliminar producto definitivamente`: `Modal`
    con nombre real, explicación de consecuencias y botón de confirmación; reemplaza
    `window.confirm`. Purgar usa variante `btn--danger` y explica que es irreversible.
- `ProductList` deja de llamar `window.confirm` (onPurge directo); `ProductsPage` concentra la
  confirmación.
- Edición masiva:
  - `Aplicar` abre un `Modal` de confirmación que muestra acción en español, valor formateado
    y ámbito **exactamente elegido** (página / todos los filtrados / selección) con su cantidad;
    confirmar ejecuta el API con ese ámbito y sin el `window.confirm` anidado. El select de
    ámbito manda (sin invertir «Aceptar=todos / Cancelar=página»).
  - Select de acción y tabla de vista previa en español: `Descuento %`, `Descuento fijo`,
    `Variar precio ±%`, `Stock`, `Categoría`; campos `Precio`, `Descuento`, `Stock`,
    `Categoría`; valores en CLP, `Con stock`/`Sin stock`, nombre visible de categoría.
  - Botón de aplicar deshabilitado/mostrando progreso mientras la petición está en vuelo;
    errores de API visibles en el banner de la página.
- Tests unitarios nuevos/actualizados: duplicar por modal (éxito/cancelar/error), archivar/
  restaurar/purgar por modal (confirmar y cancelar, con `withFreshRev`), bulk por modal con
  ámbito página/todos/selección (verifica que se envía el ámbito elegido y no se pisa),
  invalidación de vista previa al cambiar filtros/acción, textos de vista previa en español,
  validación de valor/categoría.
- E2E `test/e2e/scope.spec.ts`: reemplazar `withConfirmAssertion` de Productos por interacción
  con `getByRole('dialog', …)` para purga y los tres casos de aplicación masiva; conservar las
  aserciones de resultado (60/50/2 productos aplicados) y actualizar comentarios (plan 126 ya no
  usa `window.confirm` en Productos). No tocar `change-set.spec.ts` ni `media-workbench.spec.ts`.

### Commit 3 — `fix(admin): Conflictos sin perder la página y con valores manuales válidos`

- `ConflictsPage`:
  - Separar error de carga inicial (`loadError`) y error de acción (`actionError`): sólo el
    fallo inicial reemplaza la vista (con encabezado, `role="alert"` y `Reintentar`); un fallo
    al resolver/reintentar se muestra inline (Feedback) y conserva encabezado, KPIs, tabs y
    lista.
  - Resolución `manual`: exigir valor manual no vacío antes de llamar al API; enviar
    `manual_value` recortado; limpiar la resolución local del campo tras éxito.
  - Etiquetas en español para campos (`Precio`, `Descuento`, `Stock`, `Categoría`, `Nombre`,
    `Descripción`, `Imagen`, `Imagen AVIF`, `Archivado`), estados (`Sin resolver`, `Resolviendo`,
    `Resuelto`, `Reintentando`, `Fallido`), resoluciones (`Local`, `Servidor`, `Manual`) y tipo
    de entidad (`Producto`); usar `Badge` del sistema en vez de estilos inline; heading de
    auditoría `Fecha`.
  - Deshabilitar acciones mientras hay una petición en vuelo (`busyKey`).
- Tests: error de acción conserva la lista; validación manual sin llamada al API; resolución
  manual envía el valor; etiquetas en español; carga inicial y reintento siguen funcionando.

### Commit 4 — `fix(admin): Medios con productos completos y polling seguro`

- `MediaPage`:
  - Cargar todas las páginas de productos para el selector (mismo patrón determinista que
    Vitrina: `limit: 200`, tope `MAX_PRODUCT_PAGES = 50`, corta cuando `items.length < limit` o
    se alcanza `total`). No se agrega búsqueda ni rediseño del selector.
  - Categoría OG: tipo con `display_name?`; mostrar `display_name.default ?? key`, seguir
    guardando `slug ?? key` como valor (contrato E2E `bebidas`).
  - `handleFile`: `try/catch/finally` para FileReader, `uploadMedia` y lectura de respuesta;
    estado `uploading` que deshabilita el botón de crear intent y muestra «Subiendo…»; errores
    de red legibles en el banner `role="alert"`; conservar el mensaje de éxito existente
    (`… inspeccionado y en staging …`).
  - Polling de intents: helper cancelable con `useRef` (timers + montado); termina en estado
    terminal, si el intent desaparece o tras un tope de intentos; captura errores y recarga;
    cleanup al desmontar; el batch `run` también poll-ea los intents aplicados. Conservar el
    texto de éxito del batch (`Batch run/cancel/discard: N aplicados…`) por contrato E2E.
  - Ayuda de conteos por estado con `MEDIA_STATUS_LABEL`; badge de tipo de intent en español
    (`AVIF`, `Variante 480`, `OG`, `Eliminar OG`).
- Mantener `window.confirm` en Medios en este plan (diferido explícitamente; `media-workbench`
  aserta el diálogo nativo). No cambiar mensajes de éxito que el E2E de medios verifica.
- Tests: paginación de productos (`limit: 200`, página 2); categoría OG con nombre visible;
  error de red en subida con `role="alert"` y estado `uploading`; polling que consulta y recarga
  al terminar; cleanup de timers al desmontar; etiquetas de estado/tipo; tests E2E de medios
  existentes sin cambios.

## Fuera de alcance

- No se toca `HistoryPage`, `SyncStoreButton`, `CommsPage`, `PublicationPage`, `ImportPage`,
  `SettingsPage`, `HelpPage` ni `DiagnosticsPage` (los `window.confirm` de History y
  SyncStoreButton quedan para un plan posterior; `change-set.spec.ts` depende de ellos).
- No se reemplazan los `window.confirm` de Medios (ver arriba).
- No se cambia el backend, el esquema de datos, OpenAPI ni el storefront.
- No se rediseña la tabla de Productos ni la Vista previa masiva (sólo se corrigen estados y
  copy); no se implementa búsqueda en el selector de productos de Medios.

## Invariantes / STOP conditions

- Un clic simple en una fila de producto nunca abre el formulario de edición; abre el
  inspector. Doble clic y el botón `Editar` abren el Drawer de edición.
- Ningún error de escritura de Producto se pierde detrás del Drawer: siempre se renderiza un
  `role="alert"` visible dentro del formulario, y el formulario permanece abierto para corregir.
- La aplicación masiva usa exactamente el ámbito elegido en el select; el modal de confirmación
  lo declara con su cantidad antes de ejecutar. Confirmar = ejecutar ese ámbito; cancelar = no
  llamar al API.
- `ProductList` y `ProductsPage` no usan `window.confirm`/`window.prompt` tras el commit 2.
  Los E2E de Productos (`scope.spec.ts`) se actualizan al flujo modal y conservan las
  aserciones de resultado; `change-set.spec.ts` y `media-workbench.spec.ts` no se modifican.
- En Conflictos, un error de acción no elimina datos ya cargados; la resolución manual exige
  valor no vacío. La vista de error inicial conserva `role="alert"` y el botón `Reintentar`.
- En Medios, el selector de productos incluye todos los productos paginados (hasta el tope
  documentado); no queda ningún timer de polling vivo tras desmontar la página.
- Contratos de código a11y de `a11ySourceContract.test.ts` intactos (`role="main"`,
  `aria-label="Productos"`, `role="alert"`, `aria-live`, `aria-label="Lista de productos"`,
  `role="row"`, `aria-grabbed`, `draggable`, `scope="col"`).
- Textos/roles preservados: E2E smoke (`h1` Productos/Categorías/Medios/Conflictos/etc.),
  `Producto creado ✓`, `Producto actualizado ✓`, `Producto archivado ✓`, `Producto restaurado ✓`,
  `Producto eliminado definitivamente ✓`, `Intent creado`, `Batch …: N aplicados`.

## Verificación

Resultado (2026-12-25):

- `npm run admin:test` — 132 archivos, 1062 tests verdes (incluye los nuevos casos de
  Productos, Conflictos y Medios).
- `npm run admin:typecheck`, `npm run admin:lint` (0 errores, 262 warnings) y
  `npm run admin:build` — verdes.
- E2E con `PLAYWRIGHT_SKIP_BUILD=1`:
  - `playwright.scope.config.ts` — 17/17 verdes (incluye los flujos modales de purga y
    edición masiva actualizados).
  - `playwright.config.ts test/e2e/content-manager-smoke.spec.ts` — 15/15 verdes.
  - `playwright.products.config.ts` — 2/2 verdes.
  - `playwright.media.config.ts test/e2e/media-workbench.spec.ts` — 3/3 verdes.
- `node tools/check-plan-archive.mjs` y `npm run guardrails:assets` (0 assets huérfanos,
  1269 referencias) — verdes.

Pasos ejecutados según el plan original:

1. Tests foco por commit: `productsPage`, `productListAndForm`, `productsFeedback`,
   `productsUndo`, `uxOverhaul`, `secondaryPages`, `mediaPage` y
   `a11ySourceContract`.
2. `npm run admin:test`, `npm run admin:typecheck`, `npm run admin:lint`, `npm run admin:build`.
3. E2E foco smoke + scope + products + media.
4. `node tools/check-plan-archive.mjs` + `npm run guardrails:assets`.

## Deferred

Registrados en [`DEFERRALS`](../docs/operations/DEFERRALS.md) en el mismo commit de cierre:

- `window.confirm` nativos restantes en Medios (`Descartar` de intents y batch) y en
  `HistoryPage` / `SyncStoreButton`: el plan los deja fuera porque
  `media-workbench.spec.ts` y `change-set.spec.ts` asertan el diálogo nativo. Reabrir al
  retomar la migración a `Modal` en esas pantallas (actualizando ambos E2E).
- Búsqueda/filtro dentro del selector de productos de Medios: el selector ya incluye todos
  los productos paginados; una búsqueda dedicada queda para una iteración posterior si el
  catálogo sigue creciendo.

## Rollback

Cuatro commits independientes sobre `main` (después del plan 317). Revertir en orden inverso
con `git revert <sha>`: Commit 4 (Medios) → Commit 3 (Conflictos) → Commit 2 (modales y edición
masiva) → Commit 1 (Productos correctitud/UX). Sin migraciones ni cambios de datos; revertir el
Commit 2 restaura `window.confirm`/`window.prompt` en Productos y los E2E originales. El
`data/category_registry.json` del árbol de trabajo del dueño no forma parte de ningún commit.
