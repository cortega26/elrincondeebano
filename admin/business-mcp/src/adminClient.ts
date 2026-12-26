import { randomUUID } from 'node:crypto';
import type { EbanoConfig } from './config.js';
import { AdminApiError, EbanoError } from './errors.js';
import type {
  BatchUpdateResponse,
  BootstrapResponse,
  BulkApplyResponse,
  BulkChangesResponse,
  CategoryRegistryResponse,
  ChangeSetApplyResponse,
  ChangeSetUndoResponse,
  DeleteProductResponse,
  GitStatusResponse,
  HealthResponse,
  HistoryResponse,
  JobRef,
  JobResponse,
  JobsListResponse,
  ProductCreatePayload,
  ProductMutation,
  ProductResponse,
  ProductWriteResponse,
  ProductsPage,
  PublicationPreviewResponse,
  RevisionResponse,
} from './types.js';

export interface ProductQuery {
  page?: number;
  limit?: number;
  q?: string;
  category?: string;
  archived?: boolean;
  out_of_stock?: boolean;
  min_price?: number;
  max_price?: number;
  discounted_only?: boolean;
  min_discount?: number;
  max_discount?: number;
}

export interface BulkCommandInput {
  command_id: string;
  action: string;
  value: number | boolean | string;
  product_ids: string[];
}

export interface PublishInput {
  commitMessage?: string;
  push: boolean;
  publishAt?: string;
}

export interface AdminApi {
  health(): Promise<HealthResponse>;
  bootstrap(): Promise<BootstrapResponse>;
  getRevision(): Promise<RevisionResponse>;
  listProducts(query?: ProductQuery): Promise<ProductsPage>;
  getProduct(id: string): Promise<ProductResponse>;
  getCategories(): Promise<CategoryRegistryResponse>;
  getHistory(): Promise<HistoryResponse>;
  createProduct(payload: ProductCreatePayload, commandId?: string): Promise<ProductWriteResponse>;
  updateProduct(
    id: string,
    baseRevision: number,
    changes: ProductMutation,
    commandId?: string
  ): Promise<ProductWriteResponse>;
  batchUpdate(
    updates: Array<{ id: string; rev: number; patch: ProductMutation }>,
    commandId?: string
  ): Promise<BatchUpdateResponse>;
  bulkPreview(input: BulkCommandInput): Promise<BulkChangesResponse>;
  bulkApply(input: BulkCommandInput): Promise<BulkApplyResponse>;
  deleteProduct(id: string, baseRevision: number): Promise<DeleteProductResponse>;
  undoChangeSet(id: string): Promise<ChangeSetUndoResponse>;
  applyChangeSet(id: string): Promise<ChangeSetApplyResponse>;
  gitStatus(): Promise<GitStatusResponse>;
  pull(): Promise<JobRef>;
  pushPending(): Promise<JobRef>;
  publicationPreview(): Promise<PublicationPreviewResponse>;
  publish(input: PublishInput): Promise<JobRef>;
  getJob(id: string): Promise<JobResponse>;
  listJobs(): Promise<JobsListResponse>;
}

type FetchLike = typeof fetch;

interface RequestOptions {
  method?: string;
  body?: unknown;
  query?: Record<string, unknown>;
}

const API_PREFIX = '/api/v1/';

interface ErrorPayload {
  error?: { code?: string; message?: string; details?: unknown };
}

function parseErrorPayload(raw: string): ErrorPayload | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as ErrorPayload;
  } catch {
    return undefined;
  }
}

function friendlyAdminMessage(status: number, message: string): string {
  if (status === 403 && /write operations are disabled|read-?only/i.test(message)) {
    return `${message} Inicia el admin con ADMIN_MODE=operator para permitir escrituras.`;
  }
  return message;
}

function withRequestId(details: unknown, requestId: string | undefined): unknown {
  if (!requestId) return details;
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    return { ...details, request_id: requestId };
  }
  return { ...(details !== undefined ? { cause: details } : {}), request_id: requestId };
}

export class AdminClient implements AdminApi {
  private readonly apiBase: URL;
  private readonly adminUrl: string;
  private readonly credential?: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: FetchLike;

  constructor(
    config: Pick<EbanoConfig, 'adminUrl' | 'adminCredential' | 'timeoutMs'>,
    fetchImpl: FetchLike = fetch
  ) {
    this.adminUrl = config.adminUrl;
    this.apiBase = new URL(API_PREFIX, `${config.adminUrl}/`);
    this.credential = config.adminCredential;
    this.timeoutMs = config.timeoutMs;
    this.fetchImpl = fetchImpl;
  }

  health(): Promise<HealthResponse> {
    return this.request('/health');
  }

  bootstrap(): Promise<BootstrapResponse> {
    return this.request('/bootstrap');
  }

  getRevision(): Promise<RevisionResponse> {
    return this.request('/products/revision');
  }

  listProducts(query: ProductQuery = {}): Promise<ProductsPage> {
    return this.request('/products', { query: query as Record<string, unknown> });
  }

  getProduct(id: string): Promise<ProductResponse> {
    return this.request(`/products/${encodeURIComponent(id)}`);
  }

  getCategories(): Promise<CategoryRegistryResponse> {
    return this.request('/categories');
  }

  getHistory(): Promise<HistoryResponse> {
    return this.request('/history');
  }

  createProduct(
    payload: ProductCreatePayload,
    commandId: string = randomUUID()
  ): Promise<ProductWriteResponse> {
    return this.request('/products', {
      method: 'POST',
      body: {
        command_id: commandId,
        issued_at: new Date().toISOString(),
        payload,
      },
    });
  }

  updateProduct(
    id: string,
    baseRevision: number,
    changes: ProductMutation,
    commandId: string = randomUUID()
  ): Promise<ProductWriteResponse> {
    return this.request(`/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: {
        command_id: commandId,
        base_revision: baseRevision,
        issued_at: new Date().toISOString(),
        payload: changes,
      },
    });
  }

  batchUpdate(
    updates: Array<{ id: string; rev: number; patch: ProductMutation }>,
    commandId: string = randomUUID()
  ): Promise<BatchUpdateResponse> {
    return this.request('/products/batch-update', {
      method: 'POST',
      body: { command_id: commandId, issued_at: new Date().toISOString(), updates },
    });
  }

  bulkPreview(input: BulkCommandInput): Promise<BulkChangesResponse> {
    return this.request('/products/bulk/preview', { method: 'POST', body: input });
  }

  bulkApply(input: BulkCommandInput): Promise<BulkApplyResponse> {
    return this.request('/products/bulk/apply', { method: 'POST', body: input });
  }

  deleteProduct(id: string, baseRevision: number): Promise<DeleteProductResponse> {
    return this.request(`/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: { base_revision: baseRevision },
    });
  }

  undoChangeSet(id: string): Promise<ChangeSetUndoResponse> {
    return this.request(`/change-sets/${encodeURIComponent(id)}/undo`, { method: 'POST' });
  }

  applyChangeSet(id: string): Promise<ChangeSetApplyResponse> {
    return this.request(`/change-sets/${encodeURIComponent(id)}/apply`, { method: 'POST' });
  }

  gitStatus(): Promise<GitStatusResponse> {
    return this.request('/git/status');
  }

  pull(): Promise<JobRef> {
    return this.request('/git/pull', { method: 'POST' });
  }

  pushPending(): Promise<JobRef> {
    return this.request('/git/push-pending', { method: 'POST' });
  }

  publicationPreview(): Promise<PublicationPreviewResponse> {
    return this.request('/publications/preview', { method: 'POST' });
  }

  publish(input: PublishInput): Promise<JobRef> {
    return this.request('/publications', {
      method: 'POST',
      body: {
        ...(input.commitMessage ? { commitMessage: input.commitMessage } : {}),
        push: input.push,
        ...(input.publishAt ? { publishAt: input.publishAt } : {}),
      },
    });
  }

  getJob(id: string): Promise<JobResponse> {
    return this.request(`/jobs/${encodeURIComponent(id)}`);
  }

  listJobs(): Promise<JobsListResponse> {
    return this.request('/jobs');
  }

  private buildUrl(path: string, query: RequestOptions['query']): URL {
    const url = new URL(path.replace(/^\//, ''), this.apiBase);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
    return url;
  }

  private buildHeaders(hasBody: boolean): Record<string, string> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (hasBody) headers['content-type'] = 'application/json';
    if (this.credential) headers['x-admin-credential'] = this.credential;
    return headers;
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const hasBody = options.body !== undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.raceWithAbort(
          this.fetchImpl(url, {
            method: options.method ?? 'GET',
            headers: this.buildHeaders(hasBody),
            ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
            signal: controller.signal,
          }),
          controller.signal
        );
      } catch (error) {
        if (error instanceof EbanoError) throw error;
        throw this.connectionError(error, controller.signal.aborted);
      }

      if (!response.ok) {
        throw await this.raceWithAbort(this.httpError(response), controller.signal);
      }
      return await this.raceWithAbort(this.parseBody<T>(response), controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  private async raceWithAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
    if (signal.aborted) throw this.timeoutError();
    return await new Promise<T>((resolve, reject) => {
      const onAbort = () => reject(this.timeoutError());
      signal.addEventListener('abort', onAbort, { once: true });
      operation.then(
        (value) => {
          signal.removeEventListener('abort', onAbort);
          resolve(value);
        },
        (error: unknown) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        }
      );
    });
  }

  private timeoutError(): EbanoError {
    return new EbanoError(
      'ADMIN_UNAVAILABLE',
      `El Content Manager no respondió en ${this.timeoutMs} ms (${this.adminUrl}).`
    );
  }

  private async parseBody<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return undefined as T;
    return JSON.parse(text) as T;
  }

  private connectionError(error: unknown, aborted: boolean): EbanoError {
    if (aborted) return this.timeoutError();
    const cause = (error as { cause?: { code?: string } }).cause;
    const code = cause?.code;
    const hint =
      code === 'ECONNREFUSED'
        ? ` Inicia el admin con "npm run admin:start" y verifica ${this.adminUrl}.`
        : '';
    return new EbanoError(
      'ADMIN_UNAVAILABLE',
      `No se pudo conectar con el Content Manager en ${this.adminUrl}.${hint}`,
      code ? { cause: code } : undefined
    );
  }

  private async httpError(response: Response): Promise<AdminApiError> {
    const raw = await response.text().catch(() => '');
    const payload = parseErrorPayload(raw);
    const baseMessage =
      payload?.error?.message ?? `HTTP ${response.status}: ${response.statusText}`;
    const requestId = response.headers.get('x-request-id')?.trim();
    const details = withRequestId(payload?.error?.details, requestId);
    return new AdminApiError(
      response.status,
      payload?.error?.code ?? 'HTTP_ERROR',
      friendlyAdminMessage(response.status, baseMessage),
      details
    );
  }
}
