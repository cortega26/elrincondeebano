import { afterEach, describe, expect, it } from 'vitest';
import { AdminApiError } from '../src/errors.js';
import { callJson, makeRig, startHarness, type Harness } from './harness.js';

let harness: Harness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

describe('tools MCP de publicación y git', () => {
  it('publish_preview es de solo lectura y resume el preflight', async () => {
    const rig = makeRig();
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'publish_preview');

    expect(result.isError).toBe(false);
    expect(result.json).toMatchObject({ ok: true });
    expect((result.json.git as Record<string, unknown>).branch).toBe('main');
  });

  it('publish_preview explica que el admin debe estar en operator', async () => {
    const rig = makeRig();
    rig.admin.publicationPreview = async () => {
      throw new AdminApiError(403, 'FORBIDDEN', 'Write operations are disabled in read-only mode');
    };
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'publish_preview');

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'CONFIG_ERROR' });
    expect((result.json.error as { message: string }).message).toContain('ADMIN_MODE=operator');
  });

  it('publish exige confirm y no publica sin él', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'publish', { push: false });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });
    expect(rig.admin.calls.some((call) => call.method === 'publish')).toBe(false);
  });

  it('publish rechaza push a main y no toca el admin', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'publish', {
      push: true,
      confirm: true,
      commit_message: 'catálogo: prueba',
    });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect((result.json.error as { message: string }).message).toMatch(/rama/);
    expect(rig.admin.calls.some((call) => call.method === 'publish')).toBe(false);
  });

  it('publish en una rama de trabajo espera el job y reporta el resultado', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.git.branch = 'catalog/precios';
    rig.admin.nextJob = {
      id: 'job-publish',
      status: 'completed',
      result: { commit: 'def5678', pushed: true },
    };
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'publish', {
      push: true,
      confirm: true,
      commit_message: 'catálogo: precios',
    });

    expect(result.isError).toBe(false);
    expect(result.json).toMatchObject({
      branch: 'catalog/precios',
      job_id: 'job-publish',
      status: 'completed',
      timed_out: false,
    });
    expect(rig.admin.calls.find((call) => call.method === 'publish')?.args[0]).toMatchObject({
      commitMessage: 'catálogo: precios',
      push: true,
    });
  });

  it('publish bloquea un árbol con conflictos', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.git.branch = 'catalog/precios';
    rig.admin.git.hasConflicts = true;
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'publish', { confirm: true });
    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'CONFLICT' });
  });

  it('git_sync y git_push_pending exigen confirm y escriben por el admin en rama de trabajo', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.git.branch = 'catalog/precios';
    harness = await startHarness(rig.ctx);

    const noConfirm = await callJson(harness.client, 'git_sync');
    expect(noConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });

    const pulled = await callJson(harness.client, 'git_sync', { confirm: true });
    expect(pulled.isError).toBe(false);
    expect(pulled.json).toMatchObject({ job_id: 'job-pull', status: 'completed' });

    const pushed = await callJson(harness.client, 'git_push_pending', { confirm: true });
    expect(pushed.isError).toBe(false);
    expect(pushed.json).toMatchObject({
      branch: 'catalog/precios',
      ahead: 1,
      job_id: 'job-push',
    });
  });

  it('git_push_pending rechaza ramas protegidas main/master (plan 296 F1.5)', async () => {
    for (const branch of ['main', 'master']) {
      const rig = makeRig({ allowWrites: true });
      rig.admin.git.branch = branch;
      harness = await startHarness(rig.ctx);

      const result = await callJson(harness.client, 'git_push_pending', { confirm: true });
      expect(result.isError).toBe(true);
      expect(result.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect((result.json.error as { message: string }).message).toMatch(/push directo/);
      expect(rig.admin.calls.some((call) => call.method === 'pushPending')).toBe(false);
      await harness.close();
      harness = undefined;
    }
  });

  it('git_push_pending rechaza cuando no hay commits adelante', async () => {
    const rig = makeRig({ allowWrites: true });
    rig.admin.git.ahead = 0;
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'git_push_pending', { confirm: true });
    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(rig.admin.calls.some((call) => call.method === 'pushPending')).toBe(false);
  });

  it('merge_pr exige escrituras y confirmación', async () => {
    const readOnly = makeRig({ allowWrites: false });
    harness = await startHarness(readOnly.ctx);

    const noWrites = await callJson(harness.client, 'merge_pr', { pr: 7, confirm: true });
    expect(noWrites.json.error).toMatchObject({ code: 'WRITES_DISABLED' });
    expect(readOnly.gh.calls).toHaveLength(0);
    await harness.close();

    const writable = makeRig({ allowWrites: true });
    harness = await startHarness(writable.ctx);

    const noConfirm = await callJson(harness.client, 'merge_pr', { pr: 7 });
    expect(noConfirm.json.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED' });
    expect(writable.gh.calls).toHaveLength(0);
  });

  it('merge_pr bloquea checks pendientes y no fusiona', async () => {
    const rig = makeRig({
      allowWrites: true,
      pr: {
        statusCheckRollup: [{ name: 'ci', status: 'IN_PROGRESS' }],
      },
    });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'merge_pr', { pr: 7, confirm: true });

    expect(result.isError).toBe(true);
    expect(result.json.error).toMatchObject({ code: 'MERGE_BLOCKED' });
    expect(rig.gh.calls.some((call) => call.method === 'merge')).toBe(false);
  });

  it('merge_pr fusiona un PR limpio fijando el head', async () => {
    const rig = makeRig({ allowWrites: true });
    harness = await startHarness(rig.ctx);

    const result = await callJson(harness.client, 'merge_pr', {
      pr: 7,
      confirm: true,
    });

    expect(result.isError).toBe(false);
    expect(result.json).toMatchObject({
      merged: true,
      pr: 7,
      method: 'squash',
      deleted_branch: true,
      head_commit: 'abc1234def5678',
    });
    const mergeCall = rig.gh.calls.find((call) => call.method === 'merge');
    expect(mergeCall?.args[1]).toMatchObject({
      method: 'squash',
      deleteBranch: true,
      matchHeadCommit: 'abc1234def5678',
    });
  });

  it('merge_pr exige allow_no_checks cuando el PR no tiene checks', async () => {
    const rig = makeRig({ allowWrites: true, pr: { statusCheckRollup: [] } });
    harness = await startHarness(rig.ctx);

    const blocked = await callJson(harness.client, 'merge_pr', { pr: 7, confirm: true });
    expect(blocked.json.error).toMatchObject({ code: 'MERGE_BLOCKED' });

    const allowed = await callJson(harness.client, 'merge_pr', {
      pr: 7,
      confirm: true,
      allow_no_checks: true,
    });
    expect(allowed.isError).toBe(false);
  });
});
