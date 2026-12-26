import { afterEach, describe, expect, it, vi } from 'vitest';
import { waitForJob } from '../src/jobs.js';
import { makeJob } from './fakes.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('waitForJob', () => {
  it('devuelve el job completado sin dormir', async () => {
    const sleep = vi.fn(async () => {});
    const getJob = vi.fn(async () =>
      makeJob({ id: 'job-1', status: 'completed', progress: 100, result: { ok: true } })
    );

    const result = await waitForJob({ getJob }, 'job-1', { timeoutMs: 1_000, sleep });

    expect(result).toMatchObject({ timed_out: false, job: { status: 'completed' } });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('propaga failed como JOB_FAILED con el error del server', async () => {
    const getJob = vi.fn(async () =>
      makeJob({ id: 'job-1', status: 'failed', progress: 20, error: 'push rechazado' })
    );

    await expect(waitForJob({ getJob }, 'job-1', { timeoutMs: 1_000 })).rejects.toMatchObject({
      code: 'JOB_FAILED',
      message: 'push rechazado',
      details: { job_id: 'job-1', status: 'failed', error: 'push rechazado' },
    });
  });

  it('propaga cancelled como JOB_FAILED', async () => {
    const getJob = vi.fn(async () => makeJob({ id: 'job-1', status: 'cancelled', progress: 0 }));

    await expect(waitForJob({ getJob }, 'job-1', { timeoutMs: 1_000 })).rejects.toMatchObject({
      code: 'JOB_FAILED',
      message: 'El job job-1 fue cancelado.',
      details: { job_id: 'job-1', status: 'cancelled' },
    });
  });

  it('devuelve timed_out usando el sleep inyectado cuando el job no termina', async () => {
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const sleep = vi.fn(async (ms: number) => {
      now += ms;
    });
    const getJob = vi.fn(async () => makeJob({ id: 'job-1', status: 'running', progress: 10 }));

    const result = await waitForJob({ getJob }, 'job-1', {
      timeoutMs: 1_000,
      intervalMs: 400,
      sleep,
    });

    expect(result.timed_out).toBe(true);
    expect(result.job).toMatchObject({ id: 'job-1', status: 'running' });
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([400, 400, 200]);
  });
});
