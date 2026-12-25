// Plan 197: publications/jobs (+ git ops used by the publication flow)
// domain slice of ContentManagerClient.
// Pure functions over the shared ApiRequestFn core — no call-site churn:
// the facade keeps every signature, these just move.
import type { ApiRequestFn } from './requestCore.ts';
import type { paths } from './__generated__/openapi.ts';

// Plan 214 pilot: request/response shapes derived from the generated doc
// instead of hand-written. If the doc drops publishAt, the assignment below
// fails to compile — the drift class plans 115/133 hit three times.
type PublishRequest = NonNullable<
  paths['/api/v1/publications']['post']['requestBody']
>['content']['application/json'];
type PublishResponse =
  paths['/api/v1/publications']['post']['responses'][200]['content']['application/json'];
type PreviewBuildResponse =
  paths['/api/v1/preview/build']['post']['responses'][200]['content']['application/json'];

export interface GitStatusResponse {
  branch: string;
  dirty: boolean;
  staged: string[];
  unstaged: string[];
  untracked: string[];
  ahead: number;
  behind: number;
  hasConflicts: boolean;
  /** Present when `git status` failed: the tree state is unknown. */
  status_error?: string | null;
  /** True when at least one manifest-owned path (catalog/storefront/assets) changed. */
  catalog_dirty: boolean;
  /** The manifest-owned changed paths — what a publication would commit. */
  catalog_changes: string[];
}

export interface PublicationPreviewResponse {
  preflight: {
    ok: boolean;
    checks: Array<{ name: string; status: 'pass' | 'warn' | 'fail'; message: string }>;
    errors: string[];
    warnings: string[];
    validations?: {
      products: { ok: boolean; errors: string[] };
      categories: { ok: boolean; errors: string[] };
      storefront: { ok: boolean; errors: string[] };
    };
  };
  git: GitStatusResponse;
}

export interface JobResponse {
  id: string;
  type: string;
  status: string;
  progress: number;
  started_at?: string;
  completed_at?: string;
  scheduled_at?: string;
  result?: unknown;
  error?: string;
}

// Plan 248: durable-outbox notices served by GET /jobs — a schedule that
// fired late after a restart, and one that never fired (stale or crash).
export interface RecoveredPublication {
  job_id: string;
  commit_message: string;
  publish_at: string;
  fired_at?: string;
}

export interface MissedPublication {
  job_id: string;
  commit_message: string;
  publish_at: string;
  error?: string;
}

export interface JobsListResponse {
  jobs: JobResponse[];
  recovered?: RecoveredPublication[];
  missed?: MissedPublication[];
}

export async function getGitStatus(request: ApiRequestFn): Promise<GitStatusResponse> {
  return request<GitStatusResponse>('/git/status');
}

export async function gitPull(request: ApiRequestFn): Promise<{ job_id: string; status: string }> {
  return request<{ job_id: string; status: string }>('/git/pull', { method: 'POST' });
}

export async function pushPendingGit(
  request: ApiRequestFn
): Promise<{ job_id: string; status: string }> {
  return request<{ job_id: string; status: string }>('/git/push-pending', { method: 'POST' });
}

export async function previewPublication(
  request: ApiRequestFn
): Promise<PublicationPreviewResponse> {
  return request<PublicationPreviewResponse>('/publications/preview', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function publish(
  request: ApiRequestFn,
  commitMessage?: string,
  push?: boolean,
  publishAt?: string
): Promise<PublishResponse> {
  const payload: PublishRequest = { commitMessage, push };
  if (publishAt) payload.publishAt = publishAt;
  return request<PublishResponse>('/publications', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getJob(request: ApiRequestFn, id: string): Promise<JobResponse> {
  return request<JobResponse>(`/jobs/${encodeURIComponent(id)}`);
}

export async function listJobs(request: ApiRequestFn): Promise<JobsListResponse> {
  return request<JobsListResponse>('/jobs');
}

export async function cancelJob(request: ApiRequestFn, id: string): Promise<JobResponse> {
  return request<JobResponse>(`/jobs/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
}

export type PreviewBuildTrigger = PreviewBuildResponse;

// Plan 211: trigger a flag-gated preview build (POST /preview/build is a
// mutation-class route — requires the launch credential like other writes).
export async function triggerPreviewBuild(request: ApiRequestFn): Promise<PreviewBuildTrigger> {
  return request<PreviewBuildTrigger>('/preview/build', { method: 'POST' });
}
