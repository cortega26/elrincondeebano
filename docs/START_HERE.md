# Start Here

Single entry point for agents and contributors. Use this file to choose the
right code surface, validation path, and supporting documentation before making
changes.

## Cold start

1. Confirm the runtime baseline: Node 24.x.
2. Follow [`docs/onboarding/BOOTSTRAP.md`](./onboarding/BOOTSTRAP.md).
3. Use `npm run validate` for the local baseline (full slow build; for a fast loop use `npm run lint && npm run typecheck && npm test`).
4. Use `npm run validate:release` before release or when a change touches
   shipped behavior.

## Task router

| If you need to change...                          | Start in...                                                                                                                      | Then run...                                                                         | Read next...                                                                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Storefront UI or browser runtime                  | `astro-poc/src/` (storefront), `astro-poc/src/scripts/storefront/` (browser runtime)                                             | `npm run validate:release`                                                          | `docs/architecture/CODEBASE_MAP.md`                                                                               |
| Product data or category taxonomy                 | `data/` (PR de un archivo; ver `docs/operations/CATALOG_CHANGES.md`) o `admin/content-manager/` (canónico — `npm run admin:dev`) | `npm run admin:validate && npm run build && npm run guardrails:assets`              | `docs/operations/CATALOG_CHANGES.md`, `docs/architecture/CATEGORY_REGISTRY.md`, `admin/content-manager/README.md` |
| Agent catalog operations (Business MCP)           | `admin/business-mcp/` (stdio client over the Content Manager API; admin running on `:3000`)                                      | `npm run mcp:validate`                                                              | `admin/business-mcp/README.md`                                                                                    |
| SEO, OG images, or share previews                 | `astro-poc/src/lib/seo.ts`, `tools/generate-*.mjs`                                                                               | `npm run build && npm test && npm run monitor:share-preview`                        | `docs/operations/SHARE_PREVIEW.md`                                                                                |
| Edge security headers or CSP                      | `infra/cloudflare/`, `tools/security-header-policy.mjs`                                                                          | `npm test && npm run monitor:live-contract:strict`                                  | `docs/operations/EDGE_SECURITY_HEADERS.md`                                                                        |
| Build pipeline or generated assets                | `tools/`, `config/`, root `package.json`                                                                                         | `npm run validate:release`                                                          | `docs/repo/STRUCTURE.md`                                                                                          |
| CI workflows or release gating                    | `.github/workflows/`, `tools/`, `package.json`                                                                                   | `npm run validate:release`                                                          | `docs/operations/RUNBOOK.md`                                                                                      |
| Performance, scalability, or maintainability work | `astro-poc/`, `astro-poc/src/scripts/storefront/`, `tools/`, `docs/`                                                             | `npm run validate:release` plus `npm run lighthouse:audit` when UX/perf is affected | `docs/architecture/ENGINEERING_PRIORITIES.md`                                                                     |
| Docs, runbooks, or ADRs                           | `README.md`, `CONTRIBUTING.md`, `docs/`                                                                                          | Markdown lint, then `npm run validate` when executable contracts are affected       | `docs/operations/DOCUMENTATION.md`                                                                                |
| Agent prompts, context, or API-token efficiency   | Agent config and the owning workflow                                                                                             | Measure tokens, retries, latency, and first-pass success                            | `docs/operations/AI_EFFICIENCY.md`                                                                                |

## Canonical commands

| Goal                     | Command                                                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local baseline           | `npm run validate` (full slow build; fast loop: `npm run lint && npm run typecheck && npm test`)                                                    |
| Full release gate        | `npm run validate:release`                                                                                                                          |
| Build only               | `npm run build`                                                                                                                                     |
| Browser suite only       | `npm run test:e2e` (`PLAYWRIGHT_SKIP_BUILD=1` reuses `dist/` when sources are unchanged; requiere `npx playwright install chromium` la primera vez) |
| Live share-preview probe | `npm run monitor:share-preview`                                                                                                                     |
| Markdown lint            | `npm run lint:md`                                                                                                                                   |

## Ground rules

- `npm run build` is the only supported build path.
- Do not run `npm --prefix astro-poc run build` directly; it skips preflight.
- Fast/slow rule: iterate with `npm run lint && npm run typecheck && npm test`
  (~30s warm) plus `npm run test:watch` for TDD; pay for `npm run build` /
  `test:e2e` only when shipped output, data, assets, or browser behavior
  changed. Preflight hash-gates skip unchanged image steps automatically
  (`[hash-gate] … skipping` lines); `PLAYWRIGHT_SKIP_BUILD=1` skips the E2E
  rebuild.
- Treat `data/` and `assets/` as versioned source-of-truth inputs.
- Use `docs/architecture/ENGINEERING_PRIORITIES.md` when a change is driven by
  performance, scalability, maintainability, or doc-quality goals.
- Follow the ADRs for decisions that affect runtime topology, validation, or
  deployment.
- Treat audit and migration files as historical evidence; use current entry
  points for active instructions.
