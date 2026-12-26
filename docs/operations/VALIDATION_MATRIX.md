# Validation Matrix

This document defines the two supported validation tiers for local work and
release readiness.

## Validation tiers

| Tier                   | Command                    | Purpose                                                                                                                                                                                |
| ---------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local baseline         | `npm run validate`         | Local baseline (runs the full slow build) for docs, focused code changes, and iterative work before opening a PR. For a fast loop use `npm run lint && npm run typecheck && npm test`. |
| Canonical release gate | `npm run validate:release` | Full ship gate for changes that affect shipped behavior, release readiness, or CI gating.                                                                                              |

## Release gate contents

`npm run validate` runs the following stages in order:

1. `npm run lint`
2. `npm run typecheck`
3. `npm run check:e2e-selectors`
4. `npm run build`
5. `npm test`
6. `npm run check:plans`
7. `npm run guardrails:assets`

The root `typecheck` and `test` gates cover the **whole monorepo**: the
storefront (`astro-poc/`), the TypeScript Content Manager
(`admin/content-manager/`), and the Business MCP client
(`admin/business-mcp/`) — their workspace typecheck and Vitest suites run as
part of the root scripts (`admin:typecheck`, `mcp:typecheck`, `admin:test`,
`mcp:test`). The root `typecheck` gate also type-checks the Playwright E2E
specs (`typecheck:e2e`, plan 258). The MCP workspace has its own gate,
`npm run mcp:validate` (lint + typecheck + test + build).

`npm run validate:release` runs the release stages explicitly defined in
`tools/validate-release.mjs`:

1. `npm run lint`
2. `npm run typecheck`
3. `npm run check:e2e-selectors` (plan 191: ship gate owns it — D1=ADD)
4. `npm run build`
5. `npm test`
6. `npm run check:plans` (plan 191: ship gate owns it — D1=ADD)
7. `npm run guardrails:assets`
8. `npm run test:e2e`
9. `npm run monitor:share-preview`

## When to use each command

| Command                         | Required when                                                                |
| ------------------------------- | ---------------------------------------------------------------------------- |
| `npm run lint`                  | Every change.                                                                |
| `npm run typecheck`             | Runtime, shared JS, or Astro source changes.                                 |
| `npm run check:e2e-selectors`   | Storefront markup, styles, or browser-test selector changes.                 |
| `npm test`                      | Every behavior change (root + admin + Business MCP Vitest suites).           |
| `npm run mcp:validate`          | Changes in `admin/business-mcp/` (lint + typecheck + test + build).          |
| `npm run build`                 | Any change that affects shipped output or generated assets.                  |
| `npm run guardrails:assets`     | Images, catalog data, taxonomy, or build-tooling changes.                    |
| `npm run test:e2e`              | Routes, navigation, cart, rendering, service worker, or checkout UX changes. |
| `npm run monitor:share-preview` | SEO, metadata, OG-image, or share-preview changes.                           |

## Notes

- `npm run build` remains the only supported build path.
- The admin workspace exposes `test:e2e:products`
  (`playwright.products.config.ts`, plan 274); `admin.yml` runs it in the
  isolated temp-repo E2E matrix and also runs the `test-business-mcp` job
  (`npm run mcp:test:coverage`). `ci.yml` runs `unit-tests-mcp` in parallel
  with the root/admin unit jobs.
- CI enforces the `vitest.config.mts` coverage thresholds in the root
  unit-tests job (`--coverage`, plan 289) and the `admin/business-mcp`
  workspace thresholds in its `test:coverage` script; locally:
  `npm run test:coverage` (root + admin + MCP).
- CI runs `node tools/ci/catalog-build-tree-check.mjs` right after the
  canonical build and fails on tracked or untracked changes outside the
  derived-logo allowlist (plan 275).
- `npm run validate` runs the full slow build and is therefore not a fast loop;
  it is still lighter than `validate:release` (which adds `test:e2e` and the live
  `monitor:share-preview` probe). For a fast local loop use
  `npm run lint && npm run typecheck && npm test`.
- CI enforces the `vitest.config.mts` coverage thresholds in the root
  unit-tests job (`--coverage`, plan 289); locally: `npm run test:coverage`.
- The release runner is a superset of the local baseline for the static
  checks: since plan 191 (owner decision D1=ADD) it owns `check:e2e-selectors`
  and `check:plans` instead of leaving them to `npm run validate` alone.
- `monitor:share-preview` is a live-network check against the deployed site.
- If the release gate needs to change, update this file, `package.json`, and the
  ADR index together.
