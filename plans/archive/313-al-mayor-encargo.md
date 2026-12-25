# Plan 313: Al Mayor — compra planificada contra pedido, despachos programados

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado. STOP
> conditions: detente y reporta, no improvises. Al terminar, actualiza
> la fila en `plans/README.md` y, al marcar DONE, `git mv` este archivo
> a `plans/archive/` en el mismo commit.
>
> **Decisiones del operador (2026-12-13)**: (1) Al Mayor es compra
> **planificada**, separada del menoreo urgente actual; (2) **solo
> contra pedido**: sin despacho inmediato, con 1–3 despachos semanales
> en días predeterminados (sin plazos exactos prometidos en el copy:
> se promete el proceso de confirmación por WhatsApp); (3) audiencia:
> la misma, residentes de Ébano (sin expansión de radio ni de público);
> (4) días y lista inicial **provisorios editables** en la experience:
> días `miércoles` y `sábado`, 8 staples de alta rotación ya en
> catálogo — el operador confirma/ajusta antes de anunciar;
> (5) **pago 50% por adelantado y 50% al despacho** (operador,
> 2026-12-13): visible en intro, banda home y mensajes de WhatsApp
> precargados, contra confirmación del pedido; (6) **lista del operador
> y regla 24 h** (2026-12-13): atún, leche, papel sanitario, toalla
> Nova, bebidas (Coca-Cola 3L), harina de maíz (PAN), harina de trigo
> (Mont Blanc, `stock:false` en menoreo pero resoluble para encargo) y
> Felix primero como `customItem` y luego **promovido a SKU real**
> (`Felix • Alimento para gatos en sobres`, categoría Mascotas, un solo
> producto para los 4 sabores —carne, salmón, atún, pescado blanco—
> con foto única pendiente del operador), vendible en detal y Al Mayor.
> **Todos** los pedidos
> exigen ≥24 h de anticipación, sin excepción (intro, banda y mensajes).

> **Drift check (run first)**: `git diff --stat HEAD -- astro-poc/src/data/storefront-experience.json admin/content-manager/src/shared/schemas/storefront.ts astro-poc/src/lib/catalog.ts astro-poc/src/pages/index.astro`

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MEDIUM — superficie nueva (página + banda home) y un canal
  de pedido distinto (WhatsApp por ítem). Sin tocar carrito ni precios:
  rollback = revert acotado.
- **Depends on**: 312 (patrón de sección/página y de referencias curadas
  ya probado); conviene implementar después del 312.
- **Category**: storefront/catalog
- **Planned at**: commit `a347be6d`, 2026-12-13

## Why this matters

El menoreo actual captura la urgencia ("me falta hoy"). Hay otro
segmento en el mismo edificio: quien compra planificado —despensa del
mes, oficina en casa, cumpleaños— y se beneficia de entrega en la puerta
sin salir, con proceso serio (confirmación antes del pago) y precios de
volumen. Al Mayor lo captura sin contaminar la promesa urgente: canal
separado, pedido contra encargo, despacho en días fijos para batching
logístico del operador.

## Current state

- No existe superficie "al mayor": hay un nav group dormido
  `id:"test"`, label "Al Mayor", `active:false`
  (`data/category_registry.json:56-63`) — inerte, sin categorías. No se reutiliza.
- Restricción del modelo: `stock:false` → invisible
  (`getProducts()` `catalog.ts:356-359`) y el carrito rechaza
  `stock===false`. Por eso el encargo **no** va por el carrito actual:
  tarjeta con CTA a WhatsApp prellenado (el pedido sigue cerrándose por
  WhatsApp, como todo el sitio).
- Curación por referencias `{category,name}` ya resuelve contra
  productos en stock (`getProductsByReferences`); una referencia a un
  producto sin stock no resuelve en silencio (verificado: Harina está
  en featuredStaples pero hoy no se renderiza por `stock:false`).
  La lista inicial usa solo staples con `stock:true` verificadas.
- Schema canónico `home` (`admin/.../shared/schemas/storefront.ts:35-40`):
  un campo nuevo **opcional** se preserva en saves del admin (verificado
  por advisor en plan 312); sin declararlo, el próximo save lo perdería.
- `WHATSAPP_NUMBER` en `astro-poc/src/lib/formatting.ts:1`;
  links `https://wa.me/<n>?text=<encoded>` ya se construyen así en
  `printing-pricing.js:158`.
- Copy: `catalog-copy-quality.spec.js` — sin adjetivos promocionales.

## Commands you will need

| Purpose      | Command (desde raíz)                                                                          | Expected                                                |
| ------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Build rápido | `npm run build:fast`                                                                          | `dist/al-mayor/index.html` existe con días y CTAs wa.me |
| Tests        | `npm test` (raíz + admin por el schema)                                                       | verde                                                   |
| Lint/tipos   | `npm run lint` + `npm run typecheck`                                                          | verde                                                   |
| E2E          | tras build: `PLAYWRIGHT_SKIP_BUILD=1 npm run test:e2e -- test/e2e-astro/ver-al-mayor.spec.ts` | verde                                                   |

## Scope

**In scope**:

- `home.alMayor` opcional en experience + schema canónico:
  `{ dispatchDays: string[], items: ProductReference[] }`.
  Días provisorios: `["miércoles","sábado"]`. Lista del operador (decisión
  6): Atún Líder, Leche Entera, Confort Papel Sanitario, Toalla Nova,
  Coca-Cola 3L, PAN Harina de Maiz, Mont Blanc Harina sin polvos
  (resuelve aunque `stock:false`: el encargo no depende del stock de
  menoreo) + `customItems: [Felix · Comida para gatos]` sin precio.
- `getHomeAlMayor()` en `catalog.ts` (resuelve refs) +
  validación de refs en `storefrontValidation.ts` si el campo está.
- Página `/al-mayor/`: intro con promesa de proceso (sin plazos),
  días de despacho visibles, grilla de tarjetas de encargo
  (imagen responsive, nombre, descripción, precio referencial por
  unidad, CTA WhatsApp por ítem con mensaje prellenado que pide
  cantidad y ofrece los días) y CTA genérico "Armar mi lista por
  WhatsApp" (plantilla con líneas en blanco).
- Banda en home tras la sección de ofertas (donde estaba Combos):
  título, una línea de promesa, chips/día, CTA a `/al-mayor/`, chip de
  ancla "Al Mayor" solo si hay items resueltos.
- Footer: link "Al mayor".
- Tests: unit (`getHomeAlMayor` resuelve la lista, días presentes),
  e2e nuevo en la suite viva (`ver-al-mayor.spec.ts`: página renderiza,
  cada tarjeta tiene CTA wa.me con el producto en el texto, ningún
  botón "Agregar" en la página, banda en home navega), footer-layout
  suma la ruta.

**Out of scope**:

- Despacho inmediato y packs como SKUs nuevos con precio mayorista
  (decisión del operador: solo encargo; packs = plan futuro si la
  demanda lo pide).
- Unificar el encargo con el carrito (líneas "AL MAYOR" en el mensaje
  de pedido): fase 2 con demanda medida.
- Categoría nativa Al Mayor ni reactivar el nav group `test`.
- Precios de volumen: el precio mostrado es el referencial por unidad
  del catálogo; el precio final por cantidad se confirma por WhatsApp.
- Planes 296–312 sin commitear.

## Steps

### Step 0: Baseline

`npm test` (foco catálogo/admin storefront) verde o anotar rojos.
Verificar `stock:true` de cada ítem candidato en `data/product_data.json`
(duplicados por nombre: la ref resuelve al registro en stock).

### Step 1: Datos + schema

1. `home.alMayor` en `storefront-experience.json` con días e items de Scope.
2. Schema: `alMayor: z.object({ dispatchDays: z.array(z.string()),
items: z.array(productReferenceSchema) }).optional()` en `home`.
3. `storefrontValidation.ts`: si `home.alMayor` existe, validar cada ref
   con `validateProductRef` bajo path `home.alMayor.items[i]`.

**Verify**: `npm run build:fast` exit 0 (data:validate con schema canónico);
`npm run admin:test` focalizado en storefront verde.

### Step 2: Librería + página

1. `getHomeAlMayor()` en `catalog.ts`: `{ dispatchDays, items }` con
   `getProductsByReferences(items ?? [])`.
2. `astro-poc/src/pages/al-mayor.astro` (patrón SEO de `/impresiones/`):
   - `canonicalPath: '/al-mayor/'`, título "Al Mayor | El Rincón de Ébano".
   - Intro: "Compra planificada, sin urgencia" + "Pedido contra encargo.
     Despachamos en el edificio los días **miércoles y sábado**;
     confirmamos precio final, cantidad y día por WhatsApp antes del pago."
     (días interpolados desde `getHomeAlMayor()`, nunca hardcodeados).
   - Tarjetas: imagen (`getProductCardImageSource`), nombre, descripción,
     "Precio referencial por unidad" (`formatCurrency(precio - discount)`),
     CTA `<a class="btn btn-primary" href="https://wa.me/…">Encargar por
WhatsApp</a>` con texto:
     `Hola, quiero pedir por Al Mayor: <name>. Cantidad: ___.
¿Me confirmas precio final y despacho (<días>)?`
   - CTA genérico superior/al final: plantilla de lista con líneas
     `1. … (cantidad: ___)` etc.
   - Sin ningún `add-to-cart-btn` en la página (test lo afirma).

**Verify**: `npm run build:fast`; `dist/al-mayor/index.html` contiene los
días, 8 tarjetas y links wa.me; typecheck verde.

### Step 3: Banda home + footer

1. `index.astro`: sección `home-section-al-mayor` después de
   `featuredDeals` (posición de la ex-banda de combos), render solo si
   `alMayor.items.length > 0`; chip "Al Mayor" en `anchorItems` con la
   misma condición. Copy sin plazos: "pide hoy, recíbelo en tu puerta
   el próximo día de despacho".
2. Por clases de orden en `global.css`: la banda es un flex item más de
   `.home-layout`; asignarle `order` tras deals solo si el layout lo
   requiere (verificar, no asumir números).
3. Footer: link `/al-mayor/` "Al mayor" junto a Artesanales.

**Verify**: build verde; home contiene `home-section-al-mayor` sin la
palabra "Combos"; lint verde.

### Step 4: Tests

1. Unit raíz: `getHomeAlMayor()` devuelve los días configurados y ≥1
   ítem resuelto con precio>0.
2. E2E `test/e2e-astro/ver-al-mayor.spec.ts`: goto `/al-mayor/`, heading
   visible, tarjetas con links `wa.me` cuyo texto decodificado contiene
   el nombre del producto, cero `.add-to-cart-btn`, días visibles;
   desde home, la banda linkea a la página.
3. `footer-layout.spec.ts`: sumar `/al-mayor/` a ROUTES.

**Verify**: `npm test` verde; e2e con `PLAYWRIGHT_SKIP_BUILD=1` verde;
`npm run validate` verde al cierre.

### Step 5: Cierre

- Fila 313 en `plans/README.md`; DONE → `git mv` a `plans/archive/` en el
  mismo commit. Sugeridos:
  `feat(storefront): Al Mayor contra pedido (plan 313)`,
  `test(e2e): Al Mayor por encargo (plan 313)`.
- Rollback: `git revert` de esos commits.

## Test plan

- Unit: resolución de la colección y días desde experience.
- E2E: página, CTAs wa.me por ítem, ausencia de carrito, banda home, footer.
- Regresión: admin storefront (schema opcional no rompe fixtures),
  suites de catálogo/carrito intactas.

## Done criteria

- [x] `/al-mayor/` pública con días configurables desde experience, tarjetas de encargo con WhatsApp prellenado y cero botones de carrito.
- [x] Banda home + chip + footer presentes solo si la colección resuelve ítems.
- [x] `npm run validate` verde; fila 313 en README de planes; plan archivado al DONE.

## Resultado de ejecución (2026-12-25)

- Implementación en `1c332395` (colección, página, banda home, chip, footer, schema opcional
  y validación de refs), `e0ca84ce` (pago 50/50), `10099aad` (lista del operador, `customItems`,
  regla 24 h) y `a58f1568` (Felix como SKU único detal + Al Mayor).
- Desvío detectado y corregido en el cierre (`9be3df1b`): la banda `.home-layout__al-mayor`
  no tenía `order` en el flex de la home (default 0 la habría mostrado antes del hero);
  se asignó `order: 8` tras Ofertas (`order: 7`) y se extendió el E2E para verificar la
  posición visual, el enlace de cada tarjeta con su producto en el mensaje y la ausencia
  de botones de carrito.
- Verificación en worktree limpio: `npm run validate` exit 0 (root vitest, admin 1075,
  mcp 52, build, `check:plans`, `guardrails:assets` 0 huérfanos); `ver-al-mayor.spec.ts`
  3/3 y el resto de specs de 312/313 verdes. Deferred de encargo unificado/packs registrado
  en `docs/operations/DEFERRALS.md`.

## STOP conditions

- El campo opcional rompe fixtures del admin que cuentan claves exactas:
  STOP y reportar; no relajar tests a ciegas.
- Ningún ítem candidato resuelve por stock (lista vacía en build):
  STOP — no publicar una sección vacía; reportar la lista real.
- Se requiere tocar el carrito para cumplir el diseño: STOP (fuera de scope).

## Maintenance notes

- Días y lista provisorios: el operador los confirma en
  `storefront-experience.json` `home.alMayor` antes de anunciar.
- **Deferred (trigger observable)**: encargo unificado en el carrito y
  packs mayoristas como SKU, reabrir solo si las consultas por WhatsApp
  de Al Mayor se sostienen (medir con las propias conversaciones, sin
  telemetría nueva — ADR 0010).
- El nav group dormido `test`/"Al Mayor" sigue inerte: no reactivarlo
  sin un plan de taxonomía que lo justifique.
