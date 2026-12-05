---
world: cuaderno-de-despacho
mode: operate
updated: 2026-12-05
---

# Design System — El Rincón de Ébano Content Manager

## Visual World

**Cuaderno de Despacho** — a calm, daylight-first commerce operations studio built around flat 1px hairline architecture, a soft tinted botanical-slate navigation rail (`#edf1ee`), pure-white work canvas (`#ffffff`), committed deep pine primary (`#1b5e4b`), and a uniform 1.5px-stroke SVG icon system.

- **Mode:** Operate (scanability, consistency, speed, and zero decorative noise).
- **Primary Scene:** Desktop/laptop in daylight, with responsive mobile/tablet navigation and matched dark mode (`[data-theme="dark"]`).

## Color Tokens

Source of truth: [`src/web/styles/global.css`](src/web/styles/global.css).

| Role              | CSS Token                                | Light (`:root`)       | Dark (`[data-theme="dark"]`) | Usage                                              |
| ----------------- | ---------------------------------------- | --------------------- | ---------------------------- | -------------------------------------------------- |
| Primary Canvas    | `--color-bg`                             | `#ffffff`             | `#0f1512`                    | Main work area & topbar                            |
| Elevated Surface  | `--color-surface`                        | `#ffffff`             | `#141c18`                    | Panels, tables, overlays                           |
| Subtle Surface    | `--color-surface-subtle`                 | `#f6f7f5`             | `#18221d`                    | Secondary toolbars, table headers, preview blocks  |
| Hover Surface     | `--color-surface-hover`                  | `#f1f4f1`             | `#1e2a24`                    | Interactive row & button hover                     |
| Navigation Rail   | `--color-rail-bg`                        | `#edf1ee`             | `#121916`                    | Persistent 232px sidebar rail                      |
| Rail Active Pill  | `--color-rail-active`                    | `#dce6e0`             | `#1f3129`                    | Active route highlight (no side-bar stripes)       |
| Primary Ink       | `--color-text`                           | `#141d19`             | `#eaf1ec`                    | Headings, data, primary labels                     |
| Secondary Ink     | `--color-muted`                          | `#526059`             | `#9ab0a5`                    | Descriptions, metadata, table headers              |
| Subtle Ink        | `--color-subtle`                         | `#53615a`             | `#7c9388`                    | Placeholders, shortcut hints, strikethrough prices |
| Primary Action    | `--color-primary`                        | `#1b5e4b`             | `#52b79a`                    | Primary CTAs, active tabs, focus rings             |
| Primary Hover     | `--color-primary-hover`                  | `#144839`             | `#6bc8ad`                    | Primary button hover                               |
| Primary Soft Tint | `--color-primary-soft`                   | `#e6f1ed`             | `rgba(82, 183, 154, 0.16)`   | Selection tint, active toggles                     |
| Success           | `--color-success` / `--color-success-bg` | `#16653d` / `#ecf7f1` | `#6ed49c` / `#13281d`        | In-stock pills, clean sync, success banners        |
| Warning           | `--color-warning` / `--color-warning-bg` | `#924a0a` / `#fef6e9` | `#f0be74` / `#2d2111`        | Pending changes, recovery notes, missing photos    |
| Danger            | `--color-danger` / `--color-danger-bg`   | `#b42323` / `#fdf2f2` | `#f07e7e` / `#2f1818`        | Out-of-stock pills, destructive actions, errors    |
| Info              | `--color-info` / `--color-info-bg`       | `#155572` / `#edf6fb` | `#78c4e8` / `#122530`        | Informational banners & job status                 |
| Hairline Border   | `--color-border`                         | `#e2e6e2`             | `#24302a`                    | Layout dividers, tables, sections                  |
| Control Border    | `--color-border-strong`                  | `#c8cfc9`             | `#374840`                    | Inputs, selects, secondary buttons                 |

## Typography

- **Font Family:** Local `Archivo` (`/assets/fonts/archivo.woff2`, served by Fastify with `font/woff2` MIME) with `system-ui, -apple-system, 'Segoe UI', sans-serif` fallback. Monospace (`--font-mono`) strictly for IDs, JSON snippets, file paths, and `<kbd>` hints.
- **Fixed `rem` Scale (1.15–1.2 steps):**
  - `--text-xs`: `0.75rem` (12px) — badges, metadata, table headers, hints
  - `--text-sm`: `0.8125rem` (13px) — buttons, inputs, table cells, navigation
  - `--text-base`: `0.875rem` (14px) — body copy
  - `--text-md`: `1rem` (16px) — drawer/modal titles, subheadings
  - `--text-lg`: `1.1875rem` (19px) — section headings (`h2`), summary figures
  - `--text-xl`: `1.4375rem` (23px) — page titles (`h1`, `-0.025em` tracking)
- **Numerals:** `font-variant-numeric: tabular-nums` on all prices, discounts, counts, and table numeric columns.

## Elevation, Spacing & Browser Chrome

- **Single-declaration elevation:** Layout surfaces (`.cm-section`, `.cm-card`, `.cm-filter-bar`, `.cm-table-wrap`) use flat 1px hairline borders with **no drop shadow**. Nested tables inside `.cm-section`/`.cm-card` collapse their outer border automatically to prevent double-bordered nesting. Layered shadow (`--shadow-overlay`) is reserved exclusively for floating overlays (`.cm-drawer`, `.cm-modal`).
- **Spacing scale (4px base):** `--space-1` (4px) through `--space-8` (32px). Sidebar width `232px`; sticky topbar height `52px`; control min-height `34px` (`28px` for `.btn--sm`).
- **Browser surfaces:** Custom `::selection` (`--color-primary-soft`), `caret-color: var(--color-primary)`, thin scrollbars (`scrollbar-color`, `::-webkit-scrollbar`), and `text-underline-offset: 3px`.

## Shared Component Vocabulary (`src/web/app/ui/`)

| Component       | File                                  | Purpose                                                                                                                |
| --------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `Icon`          | `src/web/app/ui/Icon.tsx`             | Uniform 1.65px-stroke SVG icon set (`24x24` viewBox, 38 icons). Never substitute Unicode glyphs for icons.             |
| `Drawer`        | `src/web/app/ui/Drawer.tsx`           | Right-hand slide-over focus-trapped panel (`md` 470px, `lg` 600px) with flat hairline sections (`.cm-drawer-section`). |
| `Modal`         | `src/web/app/ui/Modal.tsx`            | Focus-trapped overlay dialog (used by `CommandPalette`).                                                               |
| `Badge`         | `src/web/app/ui/Badge.tsx`            | Semantic rounded pills (`neutral`, `brand`, `success`, `warning`, `danger`, `info`).                                   |
| `TableSkeleton` | `src/web/app/ui/Skeleton.tsx`         | Animated skeleton rows for loading states (`aria-live="polite"`, respects `data-reduce-motion`).                       |
| `EmptyState`    | `src/web/app/ui/EmptyState.tsx`       | Teaching empty state with SVG icon, message, and primary recovery action.                                              |
| `Feedback`      | `src/web/app/components/Feedback.tsx` | Unified dismissible status (`role="status"`, auto-dismiss 5s) and error (`role="alert"`, persistent) banner.           |

## Interaction & Responsive Rules

- **Primary CTA discipline:** One `.btn--primary` per viewport (e.g., `+ Nuevo` on Products; bulk `Aplicar` promotes to primary only when rows are selected or a preview is active).
- **Tri-state Stock filtering:** Both the inline segmented status rail (`Todos` / `En stock` / `Sin stock` / `Con descuento` / `Sin imagen`, showing full-catalog counts) and the Stock `<select>` filter support `out_of_stock=false` (in stock only), `out_of_stock=true` (out of stock only), and `undefined` (all).
- **Breakpoint `<= 960px`:** Sidebar converts to a slide-out drawer with scrim; segmented rail scrolls horizontally without wrapping; topbar hides `<kbd>` hints and truncates search label cleanly; 2-column form grids stack to 1 column.
- **Preferences:** Full support for `data-theme="dark"`, `data-density="compact"`, `data-high-contrast="true"`, `data-reduce-motion="true"`, and root `fontScale`.
