import type { AdminApi } from '../adminClient.js';
import type { EbanoConfig } from '../config.js';
import { EbanoError, errorMessage, isEbanoError } from '../errors.js';
import type { GhApi } from '../ghClient.js';
import { waitForJob } from '../jobs.js';
import type { JobRef } from '../types.js';

export interface ToolContext {
  admin: AdminApi;
  gh: GhApi;
  config: Pick<EbanoConfig, 'allowWrites' | 'jobWaitMs' | 'adminUrl'>;
}

export interface ToolTextResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
  // The SDK's CallToolResult carries an open index signature; mirror it so
  // plain tool results stay structurally assignable.
  [key: string]: unknown;
}

export type ToolHandler<Args> = (args: Args) => Promise<ToolTextResult>;

export function jsonResult(payload: Record<string, unknown>, summary?: string): ToolTextResult {
  const body = summary ? { summary, ...payload } : payload;
  return {
    content: [{ type: 'text', text: JSON.stringify(body, null, 2) }],
  };
}

export function toolError(error: unknown): ToolTextResult {
  const message = errorMessage(error);
  const code = isEbanoError(error) ? error.code : 'INTERNAL_ERROR';
  const details = isEbanoError(error) ? error.details : undefined;
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            summary: `Error: ${message}`,
            error: { code, message, ...(details !== undefined ? { details } : {}) },
          },
          null,
          2
        ),
      },
    ],
    isError: true,
  };
}

export function guarded<Args>(handler: ToolHandler<Args>): ToolHandler<Args> {
  return async (args) => {
    try {
      return await handler(args);
    } catch (error) {
      return toolError(error);
    }
  };
}

export function requireWrites(ctx: ToolContext): void {
  if (!ctx.config.allowWrites) {
    throw new EbanoError(
      'WRITES_DISABLED',
      'El MCP está en modo lectura. Define EBANO_ALLOW_WRITES=1 y reinicia el servidor para escribir.'
    );
  }
}

export function requireConfirm(value: boolean | undefined, action: string): void {
  if (value !== true) {
    throw new EbanoError(
      'CONFIRMATION_REQUIRED',
      `La acción "${action}" exige confirm: true. No se ejecutó nada.`
    );
  }
}

export async function settleJob(ctx: ToolContext, ref: JobRef): Promise<Record<string, unknown>> {
  const { job, timed_out } = await waitForJob(ctx.admin, ref.job_id, {
    timeoutMs: ctx.config.jobWaitMs,
  });
  return {
    job_id: ref.job_id,
    status: job.status,
    timed_out,
    progress: job.progress,
    result: job.result ?? null,
    error: job.error ?? null,
    ...(timed_out ? { note: 'El job sigue en curso; consulta job_status con este job_id.' } : {}),
  };
}

export function isProtectedBranch(branch: string): boolean {
  return branch === 'main' || branch === 'master';
}
