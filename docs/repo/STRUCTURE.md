# Repository Structure and Conventions

## npm workspace layout

This repo has a root package and three workspaces (`astro-poc/`,
`admin/content-manager/`, `admin/business-mcp/`). The root lockfile installs
all four packages with one deterministic command:

```bash
npm run bootstrap
```

Do not run a separate install inside `astro-poc/`, `admin/content-manager/`,
or `admin/business-mcp/`.

The canonical cold-start instructions live in
[`docs/onboarding/BOOTSTRAP.md`](../onboarding/BOOTSTRAP.md).

The canonical production build is always `npm run build` from the repo root — it runs the shared preflight pipeline and then delegates to `astro-poc/`.

## Directory reference

| Directory                | Role                                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `astro-poc/`             | **Active production storefront.** Astro app; `npm run build` outputs to `astro-poc/dist/`.                                                                                                                       |
| `data/`                  | Shared build inputs: `product_data.json`, `categories.json`, `category_registry.json`. Read by preflight and the Astro build.                                                                                    |
| `assets/`                | Source images, fonts, CSS. Processed by preflight image pipelines before the Astro build consumes them.                                                                                                          |
| `tools/`                 | Build-time and CI scripts (image generation, guardrails, preflight, live-contract monitors). Not shipped to the browser.                                                                                         |
| `scripts/`               | Operator helpers: local dev server, smoke checklist, CI utilities.                                                                                                                                               |
| `test/`                  | Vitest specs (`*.spec.{js,ts}`), contract/guardrail suites, and Playwright E2E (`test/e2e-astro/`).                                                                                                              |
| `static/`                | Static files copied verbatim into `astro-poc/dist/` by the build.                                                                                                                                                |
| `config/`                | Shared config inputs consumed by tooling (e.g., `category_og_icon_map.json`).                                                                                                                                    |
| `infra/`                 | Cloudflare Workers config (`wrangler.toml`) for edge security headers. Not part of the static build.                                                                                                             |
| `admin/content-manager/` | TypeScript Content Manager (Fastify + React + Vite): admin canónico; CI vía `admin.yml` (working-dir `admin/content-manager/`). El manager Python/Tkinter fue retirado (plan 069/111).                           |
| `admin/business-mcp/`    | Local stdio MCP client (TypeScript) over the Content Manager API: agent catalog/publication tools with write guards; CI `unit-tests-mcp` (`ci.yml`) + `test-business-mcp` (`admin.yml`); `npm run mcp:validate`. |
| `reports/`               | Generated evidence; ignored by default, with selected baselines committed explicitly.                                                                                                                            |
| `output/`                | Playwright trace/report output. Not committed.                                                                                                                                                                   |
| `coverage/`              | Test coverage output. Not committed.                                                                                                                                                                             |
| `_archive/`              | Dead code preserved for reference only. Never imported or built.                                                                                                                                                 |
| `_products/`             | Raw product data backups. Not part of any build or test.                                                                                                                                                         |

## Data flow

```
data/product_data.json ──┐
data/categories.json ────┤
assets/images/originals ─┤──► npm run preflight ──► astro-poc/src/ ──► npm run build ──► astro-poc/dist/
config/ ─────────────────┘                                                                      │
                                                                                                └──► GitHub Pages deploy
```

**Critical:** agents must not skip the preflight step. Changes to `data/` or `assets/` are only reflected in `astro-poc/dist/` after a full `npm run build`.

## Key agent entry points

- **Storefront source:** `astro-poc/src/`
- **Product/category data:** `data/product_data.json` + `admin/content-manager/`
- **Agent catalog client:** `admin/business-mcp/` (`npm run mcp:validate`)
- **Build pipeline:** `tools/` + root `package.json` scripts
- **Tests:** `test/` + `npm test` (root + admin + Business MCP Vitest) + `npm run test:e2e`
- **Edge config (headers/CSP):** `infra/cloudflare/` — not the Astro source
- **Machine-readable map:** `docs/repo/ACTIVE_SURFACES.json`

## Top-level layout (legacy detail — retired entries kept as record)

- `src/`: retired root JS tree (plan 155) — live modules are `astro-poc/src/scripts/storefront/`.
- `assets/`: source static assets (images, fonts, CSS).
- `tools/`: build and generation pipeline scripts.
- `scripts/`: operator helpers (local servers, smoke runs, CI helpers).
- `test/` + `cypress/`: suites live in `test/` (Vitest + `test/e2e-astro/` Playwright); `cypress/` retired long ago.
- `docs/`: operational, architecture, and audit documentation.
- `admin/content-manager/`: TypeScript Content Manager (plan 127); the Python manager was retired (plan 069/111).
- `admin/business-mcp/`: local stdio MCP client over the Content Manager API (plan 296).
- `astro-poc/`: active Astro storefront source and generated deploy output in `astro-poc/dist/`.
- `_archive/legacy-storefront/`: retired EJS templates, builders, and tests kept only as historical reference.

## Script ownership

### Canonical build scripts (`tools/`)

- Image pipeline: `sync-avif-assets.js`, `rewrite-images.mjs`, `lint-images.mjs`, `gap-fill-image-variants.js` (plan 119; `generate-images.mjs` retired in plan 186 — orphan layout, superseded by gap-fill).
- Guardrails and checks: `preflight.js`, `check-determinism-paths.mjs`, `validate-category-registry.js`, `prune-backups.js`.

### Operator scripts (`scripts/`)

- Canonical: `dev-server.mjs`, `smoke-checklist.mjs`.
- Specialized/manual: `sarif_to_md.py`.

Manual/specialized scripts are kept for targeted maintenance tasks and should not be added to CI gates without explicit RFC/ADR.

## Maintainability and scaling rules

- Prefer one canonical command per workflow instead of multiple near-duplicate
  entry points.
- If a script becomes required for normal development or release readiness,
  document it in `package.json`, `docs/START_HERE.md`, and the appropriate
  runbook.
- Keep runtime code out of `tools/` and build-time code out of browser modules.
- Treat catalog growth, image growth, and test growth as default conditions:
  avoid repeated full scans when an indexed or batched approach is practical.
- Archive dead paths explicitly; do not leave them looking active in entry-point
  docs.

## Naming conventions

- JavaScript/TypeScript:
  - Use `kebab-case` for files (`product-data-manager.mjs`).
  - Keep ESM runtime modules in `.mjs` when possible.
  - Keep legacy CommonJS tooling in `.js` where required by current toolchain.
- Tests:
  - Unit/integration: `test/*.test.js` or `test/*.spec.js`.
  - E2E Playwright (active): `test/e2e-astro/*.spec.ts`.

  - Archived legacy storefront checks live under `_archive/legacy-storefront/tests/` and are outside the active assurance path.
- Documentation:
  - Prompt checkpoints (archived once completed): `plans/archive/prompt-<N>-<topic>-YYYYMMDD.md`.
  - ADR files: `docs/adr/NNNN-topic.md`.

## Import/path conventions

- Prefer relative imports within `astro-poc/src/scripts/storefront/` modules.
- Avoid deep cross-layer imports from runtime modules into `tools/` or `scripts/`.
- Do not import generated artifacts from `astro-poc/dist/` in source code.
- Keep category and product data contracts rooted in `data/` only.

## Repo hygiene rules

- Do not commit temporary logs in repo root.
- Keep generated outputs and caches out of git (`astro-poc/dist/`, `reports/`, `coverage/`, test artifacts).
- Before opening PRs, validate:
  - `npm run validate`
  - `npm run validate:release` when shipped behavior changes
- Update docs in the same PR when adding commands, changing ownership
  boundaries, or introducing long-lived constraints.
- Keep `docs/repo/ACTIVE_SURFACES.json` in sync with canonical runtime, docs,
  and workflow entry points.
