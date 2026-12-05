# Plan 297 — Content Manager UX & Design System Overhaul

- **Fecha:** 2026-12-05
- **Estado:** DONE
- **Alcance:** `admin/content-manager/` (frontend + soporte MIME `.woff2`, filtro tri-estado `out_of_stock`, validación/polling AVIF) y `tools/utils/product-contract.js`
- **Rollback:** `git revert <sha>` (sin mutaciones destructivas de esquema ni catálogo)

## Objetivo

Transformar el Content Manager de un prototipo funcional en una herramienta de operación intuitiva, rápida, visualmente profesional y fácil de mantener bajo la dirección visual **Cuaderno de Despacho** (lienzo blanco diurno `#ffffff`, rail botánico `#edf1ee`, primario verde pino `#1b5e4b`, tema oscuro `#0f1512`, tipografía local `Archivo`, íconos SVG uniformes), preservando 100% los contratos de API, accesibilidad (`a11ySourceContract`) y E2E existentes.

## Fase 1 — Design System, App Shell, Overview KPIs, Command Palette y Flujo de Productos

### 1.1 Design System y Primitivas UI (`src/web/styles/global.css`, `src/web/app/ui/`)

- Registrar `.woff2` en `MIME_TYPES` de `src/server/app.ts` para servir `/assets/fonts/archivo.woff2` localmente.
- Reemplazar los estilos mínimos y colores hardcodeados en `global.css` por tokens semánticos completos (tema claro, tema oscuro `data-theme="dark"`, alto contraste `data-high-contrast="true"`, densidad `data-density="compact"` y movimiento reducido `data-reduce-motion="true"`).
- Crear primitivas reutilizables en `src/web/app/ui/`:
  - `Drawer.tsx` — panel lateral deslizable accesible (focus trap, Escape, backdrop).
  - `Modal.tsx` — diálogo modal accesible.
  - `Badge.tsx` — etiquetas semánticas de estado.
  - `StatCard.tsx` — tarjetas KPI interactivas.
- Modernizar `Feedback.tsx` preservando `role={kind === 'error' ? 'alert' : 'status'}` y `aria-label="Descartar aviso"`.

### 1.2 App Shell, Sidebar Agrupado, Sync Global y Command Palette

- Reemplazar el `<nav>` plano de 12 enlaces en `App.tsx` por un shell con sidebar agrupado (**Catálogo**, **Operación**, **Sistema**) dentro de `<nav aria-label="Navegación principal">`, colapsable en pantallas pequeñas.
- Header superior persistente con:
  - Botón de búsqueda rápida (`Ctrl+K` / `⌘K`).
  - `SyncStoreButton` accesible desde cualquier ruta (manteniendo su contrato unitario).
  - Toggle rápido de tema claro/oscuro sincronizado con `preferences.ts`.
- `CommandPalette.tsx` (`Ctrl+K` / `⌘K`): navegación a rutas, acciones rápidas (nuevo producto, cambiar tema) y búsqueda en vivo de productos del catálogo.
- Ubicar el botón `Credencial ✓` en el pie del sidebar (accesible con teclado y compatible con `operator.spec.ts`).

### 1.3 Overview KPIs y Workbench de Productos

- `CatalogKpiStrip.tsx` en la cabecera de `ProductsPage`: productos activos, en stock (`out_of_stock=false`), sin stock (`out_of_stock=true`), con descuento y sin imagen — todos interactivos al clic.
- `FilterBar.tsx`: fila principal limpia (búsqueda, categoría, estado activo/archivado, selector tri-estado de stock `Todos` / `En stock` / `Sin stock`, checkbox `Solo descuento`, `+ Nuevo`, cambio Tabla/Galería) + barra secundaria ordenada (rango precio/descuento, Validar, exportar JSON/CSV, filtros activos).
- `productRepository.ts` + `productFilters.ts`: soporte completo de `out_of_stock=false` (solo productos en stock) con paridad en `GET /products`, `export.csv` y `bulk` (`scope: 'all'`).
- `BulkOpsBar.tsx`: selector real de categorías (`<select>`) para `set_category`, vista previa estilizada con tabla antes/después y acciones claras.
- `ProductList.tsx`: miniaturas en tabla, formato tabular de precios con precio final y badge de descuento, toggle rápido de stock en un clic, edición inline mejorada (indicador visual, guardar con Enter/blur, cancelar con Escape) y galería con tarjetas limpias.

### 1.4 Inspector y Editor en Drawer + Subida Directa de Imágenes + Precio en Vivo

- Renderizar `ProductInspector` y `ProductForm` (manteniendo `React.lazy`) dentro de `Drawer` deslizable a la derecha, sin perder el scroll del catálogo.
- `ProductForm.tsx`:
  - Calculadora de descuento en vivo (`$ CLP` o `%`) con vista previa de precio final y mini tarjeta de vitrina.
  - **Dropzone de imagen directo** (arrastrar o seleccionar archivo) que ejecuta `uploadMedia` → `createIntent(avif)` → `runIntent` → `applyIntent` y rellena `image_path` e `image_avif_path` automáticamente.
  - Selector visual mejorado de galería existente y sección plegable de rutas manuales.

## Fase 2 — Pulido de Medios, Publicación, Categorías y Ayuda

- `MediaPage.tsx`: dropzone visual prominente, tarjetas KPI por estado, flujo guiado de 3 pasos y grilla visual de inventario preservando todos los selectores E2E.
- `PublicationPage.tsx`: tarjetas estructuradas para estado Git, publicación, vista previa local y cola de trabajos, eliminando estilos inline dispersos.
- `CategoriesPage.tsx`, `BundlesPage.tsx`, `SettingsPage.tsx`, `HelpPage.tsx`: adopción de las clases del design system y documentación de `Ctrl+K` y los nuevos flujos en `HelpPage.tsx`.

## Verificación

- `npm run admin:typecheck`
- `npm run admin:lint`
- `npm run admin:build`
- `npm run admin:test` (unit + contract + integration)
- `npm run admin:test:e2e` (smoke, operator, products-lazy-form, scope, media-workbench)
- Tests unitarios nuevos para `CommandPalette`, `CatalogKpiStrip`, calculadora de precios y dropzone de `ProductForm`.
