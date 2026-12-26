import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createApp } from '../../content-manager/src/server/app.ts';
import { CREDENTIAL_HEADER } from '../../content-manager/src/server/security/launchCredential.ts';
import { AdminClient } from '../src/adminClient.js';
import type { ToolContext } from '../src/tools/helpers.js';
import { FakeGh } from './fakes.js';
import { callJson, startHarness, type Harness } from './harness.js';

const PRODUCT_ID = 'p-integracion';

let dir: string;
let app: ReturnType<typeof createApp>;
let harness: Harness | undefined;

const conflictControl: { arm: () => void; wasInjected: () => boolean } = {
  arm: () => {
    throw new Error('conflict control not initialized');
  },
  wasInjected: () => false,
};

function writeJson(filePath: string, value: unknown): void {
  writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function seedRepo(repoDir: string): void {
  mkdirSync(resolve(repoDir, 'data'), { recursive: true });
  mkdirSync(resolve(repoDir, 'astro-poc', 'src', 'data'), { recursive: true });
  mkdirSync(resolve(repoDir, 'assets', 'images'), { recursive: true });

  writeJson(resolve(repoDir, 'data', 'product_data.json'), {
    version: 'integration-test',
    last_updated: '2026-12-26T00:00:00.000Z',
    rev: 1,
    schema_version: 1,
    products: [
      {
        id: PRODUCT_ID,
        sku: 'SKU-INT-1',
        name: 'Toalla Integración',
        description: 'Producto de prueba de integración',
        price: 1000,
        discount: 100,
        stock: true,
        category: 'aseo',
        image_path: '',
        image_avif_path: '',
        order: 0,
        is_archived: false,
        rev: 1,
        field_last_modified: {},
      },
    ],
  });
  writeJson(resolve(repoDir, 'data', 'category_registry.json'), {
    rev: 1,
    nav_groups: [{ id: 'g1', active: true, sort_order: 0 }],
    categories: [
      {
        id: 'c1',
        key: 'aseo',
        slug: 'aseo',
        display_name: { default: 'Aseo' },
        nav_group: 'g1',
        sort_order: 0,
        active: true,
      },
    ],
  });
  writeJson(resolve(repoDir, 'data', 'categories.json'), {
    nav_groups: [],
    categories: [],
  });
  writeJson(resolve(repoDir, 'astro-poc', 'src', 'data', 'storefront-experience.json'), {
    trustBar: { highlights: [], statusItems: [] },
    home: {
      primaryCategories: [],
      secondaryCategories: [],
      fallbackQuickPicks: [],
      featuredStaples: [],
    },
    bundles: [],
    companionRules: [],
  });
  writeJson(resolve(repoDir, 'astro-poc', 'src', 'data', 'storefront-bundles.json'), {
    bundles: [],
  });
  writeFileSync(resolve(repoDir, 'assets', 'images', '.gitkeep'), '');
}

function commitInitialState(repoDir: string): void {
  execFileSync('git', ['add', '-A'], { cwd: repoDir, encoding: 'utf-8' });
  execFileSync('git', ['commit', '-m', 'initial'], { cwd: repoDir, encoding: 'utf-8' });
}

async function pollJobUntilTerminal(
  testHarness: Harness,
  jobId: string,
  timeoutMs = 10_000
): Promise<Awaited<ReturnType<typeof callJson>>> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const status = await callJson(testHarness.client, 'job_status', { job_id: jobId });
    if (status.isError) return status;
    const state = status.json.status;
    if (state === 'completed' || state === 'failed' || state === 'cancelled') return status;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  }
  throw new Error(`job ${jobId} did not reach a terminal state within ${timeoutMs} ms`);
}

beforeAll(async () => {
  dir = resolve(tmpdir(), `mcp-admin-it-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  seedRepo(dir);
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, encoding: 'utf-8' });
  execFileSync('git', ['config', 'user.email', 'test@test.com'], { cwd: dir, encoding: 'utf-8' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, encoding: 'utf-8' });
  commitInitialState(dir);

  app = createApp({ repoRoot: dir, enableWrites: true, logger: false });
  await app.ready();
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  const baseUrl = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : '';
  const credential = (app as unknown as { launchCredential?: string }).launchCredential ?? '';

  // Force exactly one real 409: right before the first PATCH reaches the
  // admin, a direct write bumps the product revision. product_update must
  // catch the 409, re-read the fresh revision and retry once.
  let armConflict = false;
  let conflictInjected = false;
  const fetchWithConflict: typeof fetch = async (input, init) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    );
    if (
      armConflict &&
      !conflictInjected &&
      method === 'PATCH' &&
      url.pathname.startsWith('/api/v1/products/')
    ) {
      conflictInjected = true;
      const forwarded = JSON.parse(String(init?.body ?? '{}')) as { base_revision?: number };
      const direct = await app.inject({
        method: 'PATCH',
        url: url.pathname,
        payload: {
          command_id: randomUUID(),
          base_revision: forwarded.base_revision,
          issued_at: new Date().toISOString(),
          payload: { stock: false },
        },
        headers: { 'content-type': 'application/json', [CREDENTIAL_HEADER]: credential },
      });
      expect(direct.statusCode).toBe(200);
    }
    return fetch(input, init);
  };

  const client = new AdminClient(
    { adminUrl: baseUrl, adminCredential: credential, timeoutMs: 5_000 },
    fetchWithConflict
  );
  const ctx: ToolContext = {
    admin: client,
    gh: new FakeGh(),
    config: { allowWrites: true, jobWaitMs: 0, adminUrl: baseUrl },
  };
  harness = await startHarness(ctx);

  // Exposed through the closure of the single test below.
  conflictControl.arm = () => {
    armConflict = true;
  };
  conflictControl.wasInjected = () => conflictInjected;
});

afterAll(async () => {
  await harness?.close();
  harness = undefined;
  await app?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('integración real MCP ↔ Content Manager (plan 306)', () => {
  it('search → update con rev fresca → 409 con retry → publish → job_status', async () => {
    const testHarness = harness;
    if (!testHarness) throw new Error('harness not started');

    const search = await callJson(testHarness.client, 'product_search', {
      q: 'Toalla',
      limit: 10,
    });
    expect(search.isError).toBe(false);
    expect(search.json).toMatchObject({ page: 1, limit: 10, total: 1 });
    const items = search.json.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: PRODUCT_ID,
      price: 1000,
      discount: 100,
      effective_price: 900,
      rev: 1,
    });

    const firstUpdate = await callJson(testHarness.client, 'product_update', {
      id: PRODUCT_ID,
      price: 1200,
    });
    expect(firstUpdate.isError).toBe(false);
    expect(firstUpdate.json).toMatchObject({
      retried: false,
      product: { id: PRODUCT_ID, price: 1200, effective_price: 1100, rev: 2 },
    });

    conflictControl.arm();
    const retriedUpdate = await callJson(testHarness.client, 'product_update', {
      id: PRODUCT_ID,
      price: 1500,
    });
    expect(retriedUpdate.isError).toBe(false);
    expect(conflictControl.wasInjected()).toBe(true);
    expect(retriedUpdate.json).toMatchObject({
      retried: true,
      product: {
        id: PRODUCT_ID,
        price: 1500,
        discount: 100,
        stock: false,
        effective_price: 1400,
        rev: 4,
      },
    });

    const published = await callJson(testHarness.client, 'publish', {
      confirm: true,
      commit_message: 'test publication integration',
    });
    expect(published.isError).toBe(false);
    const jobId = published.json.job_id;
    expect(typeof jobId).toBe('string');

    const job = await pollJobUntilTerminal(testHarness, String(jobId));
    expect(job.isError).toBe(false);
    expect(job.json).toMatchObject({
      id: jobId,
      type: 'publication',
      status: 'completed',
      progress: 100,
      error: null,
    });
    const result = job.json.result as { commit?: string; pushed?: boolean };
    expect(result.pushed).toBe(false);
    expect(result.commit).toMatch(/^[0-9a-f]{7,40}$/i);

    const subject = execFileSync('git', ['log', '-1', '--format=%s'], {
      cwd: dir,
      encoding: 'utf-8',
    }).trim();
    expect(subject).toBe('test publication integration');
    const committedFiles = execFileSync('git', ['show', '--name-only', '--format=', 'HEAD'], {
      cwd: dir,
      encoding: 'utf-8',
    })
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    expect(committedFiles).toEqual(['data/product_data.json']);
  });
});
