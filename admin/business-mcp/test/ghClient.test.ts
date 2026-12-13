import { describe, expect, it } from 'vitest';
import { evaluateMerge, GhClient, type CommandResult, type PrView } from '../src/ghClient.js';
import { EbanoError } from '../src/errors.js';

function makePr(overrides: Partial<PrView> = {}): PrView {
  return {
    number: 12,
    state: 'OPEN',
    isDraft: false,
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    reviewDecision: 'APPROVED',
    statusCheckRollup: [
      { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS' },
    ],
    headRefName: 'catalog/precios',
    headRefOid: 'abc1234def5678',
    baseRefName: 'main',
    url: 'https://github.com/o/r/pull/12',
    ...overrides,
  };
}

describe('evaluateMerge', () => {
  it('permite un PR limpio con checks verdes', () => {
    const result = evaluateMerge(makePr());
    expect(result.ok).toBe(true);
    expect(result.blockers).toEqual([]);
    expect(result.checks).toEqual({ total: 1, green: 1, failed: 0, pending: 0 });
  });

  it('bloquea borradores, cambios solicitados y conflicto', () => {
    const result = evaluateMerge(
      makePr({ isDraft: true, mergeable: 'CONFLICTING', reviewDecision: 'CHANGES_REQUESTED' })
    );
    expect(result.ok).toBe(false);
    expect(result.blockers.join(' ')).toMatch(/borrador/);
    expect(result.blockers.join(' ')).toMatch(/MERGEABLE/);
    expect(result.blockers.join(' ')).toMatch(/cambios solicitados/);
  });

  it('bloquea checks pendientes y fallidos', () => {
    const pending = evaluateMerge(
      makePr({
        statusCheckRollup: [
          { name: 'ci', status: 'IN_PROGRESS', conclusion: null as unknown as string },
        ],
      })
    );
    expect(pending.ok).toBe(false);
    expect(pending.checks.pending).toBe(1);

    const failed = evaluateMerge(
      makePr({
        statusCheckRollup: [{ name: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' }],
      })
    );
    expect(failed.ok).toBe(false);
    expect(failed.checks.failed).toBe(1);
  });

  it('bloquea un PR sin checks salvo opt-in explícito', () => {
    const pr = makePr({ statusCheckRollup: [] });
    expect(evaluateMerge(pr).ok).toBe(false);
    expect(evaluateMerge(pr).blockers.join(' ')).toMatch(/no tiene checks/);
    expect(evaluateMerge(pr, true).ok).toBe(true);
  });

  it('bloquea si falta el SHA del head', () => {
    const result = evaluateMerge(makePr({ headRefOid: undefined }));
    expect(result.ok).toBe(false);
    expect(result.blockers.join(' ')).toMatch(/SHA/);
  });

  it('trata un review pendiente como bloqueo', () => {
    const result = evaluateMerge(makePr({ reviewDecision: 'REVIEW_REQUIRED' }));
    expect(result.ok).toBe(false);
    expect(result.blockers.join(' ')).toMatch(/revisión aprobada/);
  });
});

describe('GhClient', () => {
  it('lee el PR con los campos necesarios y fusiona fijando el head', async () => {
    const calls: Array<{ bin: string; args: string[] }> = [];
    const runner = async (bin: string, args: string[]): Promise<CommandResult> => {
      calls.push({ bin, args });
      if (args[1] === 'view') return { stdout: JSON.stringify(makePr()), stderr: '' };
      return { stdout: 'merged\n', stderr: '' };
    };

    const gh = new GhClient('gh', runner, 'cortega26/elrincondeebano');
    const pr = await gh.view(12);
    expect(pr.headRefOid).toBe('abc1234def5678');
    expect(calls[0].args.join(' ')).toContain('headRefOid');
    expect(calls[0].args).toContain('cortega26/elrincondeebano');

    const output = await gh.merge(12, {
      method: 'squash',
      deleteBranch: true,
      matchHeadCommit: pr.headRefOid,
    });

    expect(output).toBe('merged');
    expect(calls[1].args).toEqual([
      'pr',
      'merge',
      '12',
      '--squash',
      '--delete-branch',
      '--match-head-commit',
      'abc1234def5678',
      '--repo',
      'cortega26/elrincondeebano',
    ]);
  });

  it('reporta gh ausente de forma accionable', async () => {
    const runner = async (): Promise<CommandResult> => {
      throw Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' });
    };
    const gh = new GhClient('gh', runner);
    const error = await gh.view(1).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(EbanoError);
    expect(error).toMatchObject({ code: 'GH_UNAVAILABLE' });
    expect((error as Error).message).toContain('gh auth login');
  });

  it('reporta JSON inválido como error de gh', async () => {
    const runner = async (): Promise<CommandResult> => ({ stdout: 'no-json', stderr: '' });
    const error = await new GhClient('gh', runner).view(1).catch((reason: unknown) => reason);
    expect(error).toMatchObject({ code: 'GH_ERROR' });
  });
});
