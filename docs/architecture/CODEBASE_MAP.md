# Codebase Map

Reference document for automated agents, CI tools, and new contributors. Maps every top-level directory to its responsibility, documents the build data-flow, and summarises the test layer stack.

---

## Directory responsibilities

| Directory                           | Role                                                                                                                                                                  | Written by                              | Read by                        |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------ |
| `data/`                             | Source of truth for product catalog (`product_data.json`) and category tree (`categories.json`, `category_registry.json`). **Read-only input to build** (ADR-0005).   | Admin tools / `npm run categories:sync` | Preflight pipeline, tests      |
| `assets/images/`                    | Source images: `originals/` (uploaded once), `web/` (generated variants), `og/` (Open Graph images). **Read-only input to Astro build**.                              | Image pipeline (`npm run images:*`)     | Preflight, Astro build         |
| `astro-poc/src/styles/`             | Live storefront stylesheets (`global.css`, `storefront-refinement.css`, `printing.css` — imported by layouts/pages; `assets/css/` retired by plan 239).               | Storefront dev                          | Astro build                    |
| `assets/fonts/`                     | Web fonts fetched by `npm run fonts`.                                                                                                                                 | `tools/fetch-fonts.mjs`                 | Astro build                    |
| `astro-poc/`                        | **Production Astro storefront** — the canonical runtime (ADR-0003). Contains `src/`, `public/`, `scripts/`, and its own `package.json`.                               | Storefront dev                          | CI/CD (static.yml)             |
| `astro-poc/dist/`                   | Compiled static site. Git-ignored. Deployed to GitHub Pages.                                                                                                          | `npm run build`                         | GitHub Pages (static.yml)      |
| `astro-poc/src/scripts/storefront/` | Live typed storefront JS modules (cart, state, observability — see module map below).                                                                                 | Storefront dev                          | Astro storefront, tests        |
| `test/`                             | Unit, integration, contract, guardrail, and Playwright end-to-end tests.                                                                                              | Test Sentinel                           | `npm test`, `npm run test:e2e` |
| `tools/`                            | Preflight pipeline scripts (`preflight.js`), build utilities (image generation, guardrails, canary, Lighthouse).                                                      | Repo Cartographer                       | `npm run build`, CI            |
| `scripts/`                          | Developer utility scripts: dev server, smoke test, CI helpers. Not part of the build.                                                                                 | Docs Steward                            | Local dev, CI smoke steps      |
| `admin/content-manager/`            | TypeScript Content Manager (`content-manager/`): Fastify + React + Vite, single-user loopback. Python/Tkinter retired 2026-08-11 (plan 069; tag `v1.x-python-final`). | Content Manager                         | `npm run admin:dev`            |
| `admin/business-mcp/`               | Local stdio MCP client (TypeScript) over the Content Manager API: catalog, publication, and PR-merge tools for agents; no direct JSON writes.                         | Business MCP                            | MCP clients, `npm run mcp:*`   |
| `config/`                           | Static config files read by build tools (e.g., `category_og_icon_map.json`).                                                                                          | Manual edits                            | tools/, preflight              |
| `infra/cloudflare/`                 | Cloudflare Workers source for edge security headers. Deployed via `npm run cloudflare:deploy:edge-security-headers`.                                                  | Security agent                          | Cloudflare (manual deploy)     |
| `docs/`                             | All architectural, operational, ADR, and onboarding documentation.                                                                                                    | Docs Steward                            | Agents, contributors           |
| `docs/repo/ACTIVE_SURFACES.json`    | Machine-checkable manifest of canonical runtime entry points, key docs, and critical workflows.                                                                       | Docs Steward                            | Tests, agents                  |
| `reports/`                          | Generated audit/test evidence (`lighthouse/`, `orphan-assets/`, `smoke/`, `live-contract/`, `mutation/`). Git-ignored except baselines.                               | CI/CD                                   | Reviews, incident triage       |
| `.github/workflows/`                | GitHub Actions CI/CD pipeline definitions.                                                                                                                            | CI Guardian                             | GitHub Actions                 |

---

## Build data-flow

```
data/product_data.json     ─┐
data/categories.json        │
data/category_registry.json ├─► tools/preflight.js  (npm run preflight)
assets/images/              │         │
assets/fonts/               │         │  copies/symlinks/validates
config/                    ─┘         │  inputs into astro-poc/
                                      ▼
                               astro-poc/src/
                               astro-poc/public/
                                      │
                               astro-poc/  (npm -w astro-poc run build)
                                      │
                                      ▼
                               astro-poc/dist/     ← deployed to GitHub Pages
```

**Rule:** `npm run build` is the only supported build path. It always runs preflight first. Never invoke `astro build` directly (ADR-0005: preflight must not be skipped).

---

## Module dependency map (`astro-poc/src/scripts/storefront/`)

(`src/js/` retired, plan 155; `tsconfig.typecheck.json` deleted, plan 205.)

```
astro-poc/src/scripts/storefront/
├── storefront-state.ts   Central cart/catalog state (mutation-tested, plan 145)
├── cart-view.js          Cart UI rendering + offcanvas
├── catalog-view.js       Catalog listing + filtering
├── order-submit.js       Checkout submit + money math (mutation-tested)
├── card-registry.js      Product-card registry
├── storage-contract.ts   localStorage keys + cross-tab contract
├── service-worker-sync.ts SW data-sync bridge
├── personalization.js    Personalization hooks
├── recovery-banner.js    Recovery UX banner
└── observability.js      Endpoint metrics + perf signals (ADR 0010 no-go: collection off)
```

Storefront typecheck runs via `npm run typecheck` (Astro check); unit pins
live in `test/storefront-*.spec.js`.

---

## Test layer map

| Layer                        | Runner         | File pattern                                                                              | Invoked by                                         |
| ---------------------------- | -------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Unit / spec                  | Vitest (jsdom) | `test/**/*.spec.{js,mjs,ts}`                                                              | `npm test`                                         |
| Contract                     | Vitest         | `test/*.contract.test.js`                                                                 | `npm test`                                         |
| Guardrail                    | Vitest         | `test/*.guardrail.test.js`                                                                | `npm test`                                         |
| Build metadata               | Vitest         | `test/*.build-metadata.test.js`                                                           | `npm test`                                         |
| E2E — Astro                  | Playwright     | `test/e2e-astro/**/*.spec.ts`                                                             | `npm run test:e2e`                                 |
| E2E — Admin                  | Playwright     | `admin/content-manager/test/e2e/*.spec.ts`                                                | `npm run admin:test:e2e` (+ `:import`, `:changes`) |
| Unit/contract — Business MCP | Vitest         | `admin/business-mcp/test/**/*.test.ts`                                                    | `npm run mcp:test` / `mcp:validate`                |
| Mutation                     | Stryker        | `storefront/cart-view.js`, `storefront/order-submit.js`, `storefront/storefront-state.ts` | `npm run test:mutation`                            |
| Visual regression            | Playwright     | retirado (plan 110) — la suite viva es `test/e2e-astro/`                                  | —                                                  |

`npm test` = `vitest run && npm run admin:test && npm run mcp:test` (root + admin + Business MCP Vitest suites).

---

## CI/CD workflow map

| Workflow file                          | Trigger                                   | Primary purpose                                                                                                   |
| -------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `static.yml`                           | push `main`, manual                       | Build Astro + deploy to GitHub Pages                                                                              |
| `ci.yml`                               | push/PR `main`                            | Lint → typecheck → unit tests (root/admin/MCP) → build → e2e → lighthouse → guardrails                            |
| `quality-gates.yml`                    | push/PR `main`                            | Shell, workflow, Markdown, and quality linting                                                                    |
| `images.yml`                           | push `assets/images/originals/**`, manual | Generate image variants, auto-commit                                                                              |
| `semgrep.yml`                          | push/PR `main`, weekly cron, manual       | SAST scan → SARIF → Code Scanning                                                                                 |
| `secret-scan.yml`                      | push/PR, weekly cron, manual              | Credential scan on versioned files                                                                                |
| `security-audit.yml`                   | weekly cron, manual                       | `npm audit`/`pip-audit` supply-chain checks                                                                       |
| `admin.yml`                            | changes in `admin/**`                     | Content Manager TS (install, lint, typecheck, vitest+coverage, build, e2e) + Business MCP `test-business-mcp` job |
| `post-deploy-canary.yml`               | PR `main`, post-deploy, manual            | Canary contract + live probe                                                                                      |
| `live-contract-monitor.yml`            | daily cron, manual                        | Live site health + security headers check                                                                         |
| `dependency-review.yml`                | PR                                        | Supply chain review                                                                                               |
| `product-data-guard.yml`               | changes in `data/product_data.json`       | Product data contract validation                                                                                  |
| `rollback.yml`                         | manual                                    | Orchestrated rollback                                                                                             |
| `dependabot-auto-merge.yml`            | PR `main` (Dependabot)                    | Auto-merge patch-only dependency PRs                                                                              |
| `cloudflare-edge-security-headers.yml` | manual                                    | Deploy Cloudflare Workers security headers                                                                        |

**Note:** Live probes use **GitHub-hosted `ubuntu-24.04`** runners. Cloudflare challenge behaviour was resolved by the 2026-07 migration away from self-hosted runners (ADR-0004 superseding note).

`docs/repo/ACTIVE_SURFACES.json` is the machine-readable companion to this map; update both together when changing canonical entry points or workflow ownership.

---

## Key architectural constraints

These are non-negotiable rules derived from the ADRs. Violating them will break the build or production site.

| Constraint                                                                                                                                       | Source                | Impact of violation                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- | -------------------------------------------- |
| Never skip preflight before Astro build                                                                                                          | ADR-0005              | Missing OG images, broken category pages     |
| `data/` and `assets/` are read-only build inputs — tools must not write back                                                                     | ADR-0005              | Data corruption, non-deterministic builds    |
| `astro-poc/` is the canonical runtime; legacy `pages/` path is archived                                                                          | ADR-0003              | Deploying wrong artifact                     |
| Live probes run on GitHub-hosted `ubuntu-24.04` runners                                                                                          | ADR-0004              | N/A — migration completed 2026-07            |
| `npm ci` mandatory in CI; `npm install` forbidden when lockfile is present                                                                       | AGENTS.md             | Non-deterministic dependency trees           |
| Admin writes require the launch credential; remote mode requires it on every `/api/v1` request behind a deny-by-default Cloudflare Access policy | ADR 0011/README admin | Unauthenticated write access to product data |

---

## Performance and scaling hotspots

These areas deserve extra caution because small local changes can have
repo-wide operational impact.

| Hotspot                          | Why it scales poorly when mishandled                                               | Preferred response                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `data/product_data.json` readers | Full-catalog scans and repeated transforms get more expensive as the catalog grows | Reuse normalized data, cache where practical, avoid duplicate passes                     |
| `assets/images/` pipelines       | Variant generation and orphan detection cost grows with asset count                | Keep generators deterministic, incremental where practical, and validated via guardrails |
| `test/e2e-astro/`                | Browser-suite duration grows with every route-level addition                       | Add focused coverage and justify any broad end-to-end expansion                          |
| `tools/` preflight scripts       | Every extra preflight pass affects all builds and CI runs                          | Consolidate work into existing stages before creating new ones                           |
| `docs/` entry points             | Drift increases agent onboarding cost and bad-command risk                         | Update index docs in the same PR as command or topology changes                          |
