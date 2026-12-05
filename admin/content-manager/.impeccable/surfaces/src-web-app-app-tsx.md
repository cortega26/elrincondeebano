---
version: 1
slug: 'src-web-app-app-tsx'
primary_target: 'src/web/app/App.tsx'
related_targets: ['src/web/styles/global.css', 'src/web/app/routes/ProductsPage.tsx']
---

# Surface Brief — Content Manager (`admin/content-manager`)

- **Mode:** Operate
- **Scope:** Full 12-route local-first commerce operations workstation (`Products`, `Categories`, `Vitrina/Bundles`, `Media`, `Publish`, `Import`, `Comms`, `History`, `Conflicts`, `Diagnostics`, `Settings`, `Help`)
- **Audience & Scene:** Owner/operator of El Rincón de Ébano on desktop/laptop in daylight (primary), occasional mobile/tablet check.
- **Primary Task:** High-frequency catalog management (price/stock/discount updates, end-to-end product creation with image upload, category/vitrine curation, validated Git publishing).
- **Constraints:** Local-first (`127.0.0.1`), `es-CL` copy, local `Archivo` font, zero external SaaS dependencies, full unit/contract/a11y/E2E compatibility including `React.lazy` boundary on `ProductForm`.

## Direction contract

- **THESIS:** Cuaderno de Despacho — a calm, daylight-first commerce ledger workspace that replaces the cluttered developer CRUD prototype (dark monolithic sidebar, 5 hero-metric boxes, ghost/nested cards, Unicode glyph chrome) with flat hairline architecture, tactile inline editing, and a unified 1.5px SVG icon system across all 12 routes.
- **OWN-WORLD:** Pure white primary work canvas (`#ffffff`), soft tinted botanical-slate navigation rail (`#edf1ee`), quiet stone-wash control strips (`#f6f7f5`), 1px hairline dividers (`#e2e6e2`) with zero stacked border+shadow ghost cards, obsidian-pine ink (`#141d19`), committed deep pine primary (`#1b5e4b`) strictly for primary CTAs and active selection, warm spice-amber (`#b45309`) strictly for pending-publish/warnings, crimson (`#be2a2a`) strictly for out-of-stock/destructive states, matched deep pine-obsidian dark theme (`#0f1512`), local `Archivo` on a tight 1.15–1.2 fixed `rem` scale with `tabular-nums`, and themed browser surfaces (`::selection`, scrollbars, carets).
- **STORY:** The operator lands on a calm, scannable catalog index with zero decorative noise, filters instantly by tri-state stock (`Todos` / `En stock` / `Sin stock`), category, discount, or missing photo, edits prices/stock inline or in a flat hairline-divided slide-over drawer with live `$ / %` shelf-tag preview and drag-and-drop AVIF photo upload, and publishes confidently from the persistent topbar sync control.
- **FIRST VIEWPORT:** Slim 228px tinted botanical-slate sidebar rail (custom SVG brand mark + grouped nav with uniform 1.5px SVG icons, active tinted pill without side-bar strips) paired with a 52px sticky topbar (`Ctrl+K` command palette trigger + persistent `Sincronizar tienda` action + theme toggle). Directly inside the white canvas: compact Products header with primary `+ Nuevo` button, an inline segmented status/stock bar with live counts (`Todos`, `En stock`, `Sin stock`, `Con descuento`, `Sin imagen`), a single-row primary filter strip with a quiet hairline sub-strip for numeric ranges/export, and the full-width hairline-divided catalog table immediately above the fold.
- **FORM:** Candidate 7 of 7 (Cuaderno de Despacho — Tinted Rail & Tactile Price-Tag Studio), `seed:5c859affb69d1206` (degraded roll, code-led Operate build path).
- **FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
