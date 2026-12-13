import type { AdminApi } from './adminClient.js';
import { EbanoError } from './errors.js';
import type { JobResponse } from './types.js';

export interface JobWaitResult {
  job: JobResponse;
  timed_out: boolean;
}

export interface JobWaitOptions {
  timeoutMs: number;
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function waitForJob(
  admin: Pick<AdminApi, 'getJob'>,
  jobId: string,
  options: JobWaitOptions
): Promise<JobWaitResult> {
  const intervalMs = options.intervalMs ?? 500;
  const sleep = options.sleep ?? defaultSleep;
  const deadline = Date.now() + Math.max(0, options.timeoutMs);
  let job = await admin.getJob(jobId);

  while (job.status === 'pending' || job.status === 'running') {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return { job, timed_out: true };
    await sleep(Math.min(intervalMs, remaining));
    job = await admin.getJob(jobId);
  }

  if (job.status === 'failed') {
    throw new EbanoError('JOB_FAILED', job.error || `El job ${jobId} falló.`, {
      job_id: jobId,
      status: job.status,
      error: job.error,
    });
  }
  if (job.status === 'cancelled') {
    throw new EbanoError('JOB_FAILED', `El job ${jobId} fue cancelado.`, {
      job_id: jobId,
      status: job.status,
    });
  }

  return { job, timed_out: false };
}
