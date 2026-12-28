# Cambios de catálogo vía PR

Guía para cambiar precios, descripciones, stock, productos o fotos sin el
Content Manager. El repositorio es el sistema de registro: lo que no está
versionado no existe.

## 1. Qué archivo editar

| Cambio                          | Archivo                       |
| ------------------------------- | ----------------------------- |
| Productos (precio, stock, copy) | `data/product_data.json`      |
| Categorías y taxonomía          | `data/category_registry.json` |

Nunca edites `astro-poc/src/data/products.json`, `astro-poc/src/data/categories.json`
ni `astro-poc/public/data/product_data.json`: son **salidas generadas** por
`astro-poc/scripts/sync-data.mjs` y están gitignored. Tampoco existen en un
clon fresco hasta que corras build, typecheck o los tests.

Rama: `catalog/<slug>` o `fix/<slug>`.

## 2. Cambiar un precio, descripción o stock

Edita el producto en `data/product_data.json` y actualiza la metadata:

```json
{
  "id": "p-7a7d9d85683f",
  "price": 2500,
  "rev": 4,
  "field_last_modified": {
    "price": {
      "ts": "2026-11-12T20:00:00.000Z",
      "by": "git",
      "rev": 4,
      "base_rev": 3,
      "changeset_id": null
    }
  }
}
```

Convención (el admin escribe `by: "admin"`; una PR escribe `by: "git"`):

- `product.rev += 1`;
- `product.field_last_modified.<campo> = { ts, by: "git", rev: <nuevo rev>, base_rev: <rev anterior>, changeset_id: null }`;
- raíz: `rev += 1` y `last_updated = "<mismo ISO>"`.

Hazlo con un script Node (`JSON.parse` → `JSON.stringify(data, null, 2)` +
`"\n"`) para no reescribir el archivo completo.

## 3. Reglas de descripción

Redactar solo atributos verificables que ayuden al comprador a identificar el
producto (tipo, variedad, contenido neto, presentación y características
distintivas). Usar frases breves y objetivas; evitar relleno, usos sugeridos,
juicios de valor y adjetivos promocionales. Si un dato no consta en la fuente,
omitirlo.

Lo hace cumplir `test/catalog-copy-quality.spec.js`: regex de adjetivos
promocionales, descripción que no repita el nombre y la lista de frases
genéricas retiradas.

## 4. Agregar un producto

Campos requeridos por `tools/utils/product-contract.js` y
`admin/content-manager/src/shared/schemas/product.ts`:

- `name` (1–200), `description` (≤ 1000), `price` (entero > 0), `discount`
  (entero ≥ 0 y ≤ `price`), `stock` (booleano);
- `category` (key existente en `data/category_registry.json`);
- `image_path` bajo `assets/images/` con extensión webp/jpg/png/avif/gif;
  `image_avif_path` obligatorio para imágenes raster;
- `order` (entero), `is_archived`, `rev`, `field_last_modified`;
- `id` explícito y estable (las tarjetas y el carrito lo usan como SKU).

## 4b. Crear o renombrar una categoría

`product.category` guarda la **clave** de la categoría (`SnacksDulces`), no su
`id`. Por eso:

- Una categoría nueva se crea con **+ Añadir** en Categorías (no editando otra).
- La clave de una categoría con productos **no se puede cambiar**: el admin
  responde 409 y la UI no ofrece el campo. Para «renombrar», crea la nueva y
  borra la vieja con reasignación (`reassign_to`).
- Si falta una referencia, la publicación se detiene en el paso
  `category-references` (y el pre-commit también) con la lista de productos
  afectados, antes de hacer push. Detalle: plan 316.

## 5. Agregar o cambiar una foto

Camino soportado hoy: shell local con
`npm run images:avif && npm run images:gap-fill`, y commitear `assets/images/**`
junto al cambio de catálogo; o la página Medios del Content Manager.
`images.yml` solo corre en `main` para `assets/images/originals/**` y abre una
rama `bot/optimized-images-*` para que una persona abra el PR.

Desde el Content Manager no hace falta convertir a mano: al subir un JPG, JPEG
o PNG (hasta 10 MB) el servidor genera una variante **WebP** de 480 px
(`<base>-480.webp`, `image_path`) y un **AVIF** (`<base>.avif`,
`image_avif_path`), ambos con la orientación EXIF aplicada y el lado mayor
acotado a 1280 px (plan 315). El original queda en staging y no entra al repo.
Ambos archivos se guardan en `assets/images/<carpeta-de-la-categoría>/`: la
decide el servidor (`mediaPlacement.ts`) a partir de la categoría del
formulario o del producto — nunca `assets/images/web/`. La carpeta es el slug
de la categoría, salvo `carnes_y_embutidos`, `limpieza_y_aseo`, `snacks_dulces`
y `snacks_salados` (carpetas históricas fijadas en `LEGACY_IMAGE_DIRS`). Sin
categoría elegida, el formulario no deja subir la imagen.
Calidades y tamaños viven en las constantes `MEDIA_*` de
`admin/content-manager/src/server/services/mediaJobs.ts`.

No crees workflows ad hoc con `contents: write` para subir una foto. La entrada
headless de operaciones de catálogo se diseña en el plan 295:
prototipo experimental en [`CATALOG_OPS`](../architecture/CATALOG_OPS.md).

## 6. Qué valida CI y cómo fusionar

- `test/product-data.contract.test.js` (contrato y `discount <= price`);
- `test/catalog-copy-quality.spec.js` (reglas de copy);
- build + `tools/ci/catalog-build-tree-check.mjs` (árbol reproducible);
- E2E de storefront y build-contract suites.

El ruleset de `main` exige el check `CI Verification Summary` (plan 281).
Fusiona solo cuando esté verde; no uses `--no-verify`.

## 7. Revertir

`git revert <sha del merge>` y abre una PR nueva. No edites las copias
generadas a mano: el siguiente build las regenera desde `data/`.

## 8. Costos, competencia y márgenes (privado)

Los costos de reposición, precios de competencia y márgenes **no** viven en
`data/product_data.json` (el repo y el sitio son públicos). Se administran en
la UI `/pricing` del Content Manager o por las tools MCP `pricing_*`, y se
persisten en `data/.pricing/pricing.json` (gitignored, `0600`, backups en la
misma carpeta ignorada).

- Fórmula confirmada (markup sobre costo): `piso = ceil(costo × (1 + 20%)) + $500 CLP`
  (`min_markup_percent` y `fixed_fee_clp` configurables en `/pricing` → Ajustes).
- Captura manual o CSV de mapeos y costos; los productos no-Líder usan costo
  manual. El worker de scraping (Fase 3) enviará snapshots al admin, que sigue
  siendo el único escritor.
- Las ofertas aplican descuentos al catálogo mediante una saga con outbox y
  estado (`pending|applied|expired|reverted|failed`); se revierten desde
  `/pricing` → Ajustes, por las tools MCP `pricing_apply_offer` /
  `pricing_revert_offer` o por la API.
- `publish` (y `publish_preview`) queda bloqueado mientras exista una oferta
  vencida sin revertir: una oferta `applied` con `expires_at <= ahora` o una
  `expired`. El bloqueo es global, falla cerrado si `pricing.json` está
  corrupto y solo nombra `offer_id`/`product_id` (nunca costos); las
  publicaciones programadas re-chequean el gate al dispararse.
- El Dashboard de `/pricing` desglosa cobertura y margen por categoría (con
  «Sin cobertura» cuando no hay costos, nunca 0% falso) y las notificaciones
  derivadas avisan ofertas vencidas, por vencer en 72 h y alertas de margen;
  no hay auto-reversión ni canales externos (el operador revierte en Ajustes).
