# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner/operator of **El Rincón de Ébano**, a neighborhood gourmet & everyday grocery storefront in Chile. Works primarily on a desktop or laptop at a desk in normal daylight, with occasional checks on mobile or tablet. Single-operator, high-trust local workstation (`127.0.0.1`).

## Product Purpose

Authoritative local-first Content Manager for the El Rincón de Ébano static storefront. Lets the operator maintain the entire catalog (~195 products, 22 categories), storefront vitrine/bundles, product and category imagery (WebP/AVIF/OG), WhatsApp customer/group messaging, bulk CSV/JSON imports, and Git-backed publication with build preview — turning repository JSON and asset updates into safe, fast, daily commerce operations.

## Positioning

Local-first, zero-cloud-lock-in commerce operations workspace backed directly by the repository's versioned catalog (`data/product_data.json`, `data/category_registry.json`, `data/storefront_experience.json`) with atomic writes, optimistic concurrency (`rev`), undo/redo snapshots, media derivation pipelines, and one-click validated Git publication to GitHub Pages.

## Operating Context

- **Primary scene:** Desktop/laptop in daylight; occasional mobile/tablet check.
- **Core high-frequency workflows:**
  1. Rapid price, stock (tri-state: all / in stock / out of stock), and discount updates across many products at spreadsheet speed.
  2. Adding and editing products end-to-end (details, pricing, category, photo upload + AVIF generation) without hopping across pages.
  3. Curating categories, navigation groups, subcategories, and storefront vitrine/bundles.
  4. Reviewing pending catalog changes, running local build previews, and publishing safely via Git commit + push.
  5. Composing WhatsApp promos/replies and running bulk CSV/JSON imports and exports.
- **Runtime:** Local Node 24 Fastify API (`:3000`) + React 19 / Vite 8 SPA (`:5173` dev or bundled `dist/web/`). Must remain fully functional offline/local without external SaaS dependencies.

## Capabilities and Constraints

- **All existing functional routes must remain complete and reachable:** `/products` (index `/`), `/categories`, `/bundles`, `/media`, `/publish`, `/import`, `/comms`, `/history`, `/conflicts`, `/diagnostics`, `/settings`, `/help`.
- **Preserved contracts:** All existing Vitest unit/contract/integration suites (`a11ySourceContract`, `productsPage`, `syncStoreButton`, `categoriesPage`, `publicationPage`, `importPage`, `openapi`) and Playwright E2E selectors/behaviors (including `React.lazy` boundary on `ProductForm`, keyboard shortcuts `g <key>`, `?`, `Ctrl+N/E/D/F/K`, and `CredentialPrompt` focus trap).
- **Language:** UI copy in natural Chilean Spanish (`es-CL`, CLP currency formatting).
- **Quality bar:** Must feel like a cohesive, modern commerce operations product on par with Shopify / Linear / Stripe — not a developer CRUD prototype. Secondary pages must share the exact same craft bar and component vocabulary as Products.

## Brand Commitments

- **Brand:** El Rincón de Ébano (neighborhood grocery & gourmet market).
- **Existing storefront assets available locally:** `/assets/fonts/archivo.woff2`, product images under `/assets/images/`.
- **Benchmark bar named by owner:** Cohesive modern commerce product craft (Shopify / Linear / Stripe level of clarity, restraint, iconography, and finish).

## Evidence on Hand

- Live local catalog: `data/product_data.json` (~195 products), `data/category_registry.json` (22 categories), `data/storefront_experience.json`.
- Real product photography under `assets/images/`.
- Full typed REST API + OpenAPI contract in `admin/content-manager/src/server/`.

## Product Principles

1. **Disappear into the task:** Every screen optimizes for scanability, speed, and low cognitive load — hide advanced filters and bulk mechanics until needed rather than piling controls above the fold.
2. **One cohesive workspace across every route:** Products, Categories, Vitrina, Media, Publish, Import, Comms, History, Conflicts, and Diagnostics share one component vocabulary, one SVG icon language, and one elevation/spacing grammar.
3. **Zero page-hopping for common edits:** Creating or editing a product (including photo upload/AVIF optimization and pricing) happens in place without losing table scroll position.
4. **Trustworthy state at a glance:** Pending unpublished changes, stock availability (in-stock vs out-of-stock), validation errors, and background job progress are always legible, calm, and actionable.
5. **Tactile craft without decoration:** Real SVG icons, deliberate typography scale, skeleton loading, helpful empty states, and crisp state transitions — no raw developer chrome or noisy card grids.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast (≥4.5:1 body text, ≥3:1 large text/controls), full keyboard navigation (`Tab`, `Escape`, arrow keys, `Ctrl+K`, `g <key>`), focus-trapped dialogs/drawers, semantic landmarks (`role="main"`, `nav`, `table` with `scope="col"`), `role="alert"`/`role="status"` announcements, and user preferences for theme (light/dark/system), font scale, density (comfortable/compact), high contrast, and reduced motion.
