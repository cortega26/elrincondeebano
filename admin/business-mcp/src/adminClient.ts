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
  MediaApplyResponse,
  MediaIntentCreateRequest,
  MediaIntentResponse,
  MediaInventoryResponse,
  MediaRunResponse,
  MediaUploadRequest,
  MediaUploadResponse,
  ProductCreatePayload,
  ProductListQuery,
  ProductPatch,
  ProductResponse,
  ProductWriteResponse,
  ProductsPage,
  PublicationPreviewResponse,
  RevisionResponse,
  PricingAuditQuery,
  PricingAuditResponse,
  PricingCoverageResponse,
  PricingDocumentResponse,
  PricingMappingInput,
  PricingOfferApplyInput,
  PricingOfferMutationResponse,
  PricingOffersResponse,
  PricingProductMutationResponse,
  PricingProductResponse,
  PricingRecordInput,
  PricingSettingsPatch,
  PricingSettingsResponse,
} from './types.js';

// Inputs propios de los tools MCP (schemas zod en src/tools/catalog.ts y
// src/tools/publication.ts); espejan los request bodies de
// POST /api/v1/products/bulk/* y POST /api/v1/publications.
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

// Plan 308: flujo de imagen canónico. `uploadMedia` orquesta upload →
// intents variant/avif → run → poll acotado de /media → apply, igual que
// ProductImageUploader del admin; el MCP nunca escribe archivos ni genera
// variantes. Devuelve ambos paths canónicos para product_create/update.
export interface UploadMediaInput {
  filename: string;
  bytes: Buffer;
  categoryKey?: string;
  productId?: string;
}

export interface UploadedMediaResult {
  image_path: string;
  image_avif_path: string;
  content_type: string;
  size: number;
  sha256: string;
}

export interface AdminApi {
  health(): Promise<HealthResponse>;
  bootstrap(): Promise<BootstrapResponse>;
  getRevision(): Promise<RevisionResponse>;
  listProducts(query?: ProductListQuery): Promise<ProductsPage>;
  getProduct(id: string): Promise<ProductResponse>;
  getCategories(): Promise<CategoryRegistryResponse>;
  getHistory(): Promise<HistoryResponse>;
  createProduct(payload: ProductCreatePayload, commandId?: string): Promise<ProductWriteResponse>;
  updateProduct(
    id: string,
    baseRevision: number,
    changes: ProductPatch,
    commandId?: string
  ): Promise<ProductWriteResponse>;
  batchUpdate(
    updates: Array<{ id: string; rev: number; patch: ProductPatch }>,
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
  uploadMedia(input: UploadMediaInput): Promise<UploadedMediaResult>;
  // Plan 296 Fase 2: dominio privado de precios.
  getPricing(): Promise<PricingDocumentResponse>;
  getPricingAudit(query?: PricingAuditQuery): Promise<PricingAuditResponse>;
  getPricingCoverage(): Promise<PricingCoverageResponse>;
  getPricingProduct(productId: string): Promise<PricingProductResponse>;
  getPricingSettings(): Promise<PricingSettingsResponse>;
  updatePricingSettings(
    expectedRev: number,
    input: PricingSettingsPatch
  ): Promise<PricingSettingsResponse>;
  mapPricingProduct(
    expectedRev: number,
    input: PricingMappingInput
  ): Promise<PricingProductMutationResponse>;
  recordPricingProduct(
    expectedRev: number,
    input: PricingRecordInput
  ): Promise<PricingProductMutationResponse>;
  unmapPricingProduct(
    expectedRev: number,
    productId: string
  ): Promise<PricingProductMutationResponse>;
  getPricingOffers(): Promise<PricingOffersResponse>;
  applyPricingOffer(
    expectedRev: number,
    input: PricingOfferApplyInput
  ): Promise<PricingOfferMutationResponse>;
  revertPricingOffer(expectedRev: number, offerId: string): Promise<PricingOfferMutationResponse>;
}

// El admin acepta estas extensiones para imágenes de producto (mismo set que
// ProductImageUploader.tsx; gif queda fuera porque el pipeline de aplicar AVIF
// no lo promueve a .avif).
const MEDIA_CONTENT_TYPES: Record<string, MediaUploadRequest['content_type']> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  avif: 'image/avif',
};

// Mismos intervalos que ProductImageUploader.tsx (plan 315).
const MEDIA_INTENT_POLL_MS = 180;
const MEDIA_INTENT_TIMEOUT_MS = 30_000;

function contentTypeForFilename(filename: string): MediaUploadRequest['content_type'] {
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new EbanoError(
      'VALIDATION_ERROR',
      'filename debe ser un basename de imagen sin separadores ni "..".'
    );
  }
  const dot = filename.lastIndexOf('.');
  const extension = dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
  const contentType = MEDIA_CONTENT_TYPES[extension];
  if (!contentType) {
    throw new EbanoError(
      'VALIDATION_ERROR',
      `Extensión de imagen no soportada: "${extension || filename}". Usa png, jpg, jpeg, webp o avif.`
    );
  }
  return contentType;
}

// Refleja canonicalTargetFor de mediaApplyRoutes.ts (los intents variant/avif
// renombran el target_path que decidió el servidor).
function canonicalMediaPath(type: 'variant' | 'avif', targetPath: string): string {
  if (type === 'variant') {
    return targetPath.replace(/\.[a-z0-9]+$/i, '-480.webp');
  }
  return targetPath.replace(/\.(png|jpe?g|webp)$/i, '.avif');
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

  listProducts(query: ProductListQuery = {}): Promise<ProductsPage> {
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
    changes: ProductPatch,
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
    updates: Array<{ id: string; rev: number; patch: ProductPatch }>,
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

  // ── pricing (plan 296 Fase 2) ──────────────────────────────────────────

  getPricing(): Promise<PricingDocumentResponse> {
    return this.request('/pricing');
  }

  getPricingAudit(query: PricingAuditQuery = {}): Promise<PricingAuditResponse> {
    return this.request('/pricing/audit', { query: query as Record<string, unknown> });
  }

  getPricingCoverage(): Promise<PricingCoverageResponse> {
    return this.request('/pricing/coverage');
  }

  getPricingProduct(productId: string): Promise<PricingProductResponse> {
    return this.request(`/pricing/products/${encodeURIComponent(productId)}`);
  }

  getPricingSettings(): Promise<PricingSettingsResponse> {
    return this.request('/pricing/settings');
  }

  updatePricingSettings(
    expectedRev: number,
    input: PricingSettingsPatch
  ): Promise<PricingSettingsResponse> {
    return this.request('/pricing/settings', {
      method: 'PUT',
      body: { expected_rev: expectedRev, ...input },
    });
  }

  mapPricingProduct(
    expectedRev: number,
    input: PricingMappingInput
  ): Promise<PricingProductMutationResponse> {
    return this.request('/pricing/map', {
      method: 'POST',
      body: { expected_rev: expectedRev, ...input },
    });
  }

  recordPricingProduct(
    expectedRev: number,
    input: PricingRecordInput
  ): Promise<PricingProductMutationResponse> {
    return this.request('/pricing/record', {
      method: 'POST',
      body: { expected_rev: expectedRev, ...input },
    });
  }

  unmapPricingProduct(
    expectedRev: number,
    productId: string
  ): Promise<PricingProductMutationResponse> {
    return this.request('/pricing/unmap', {
      method: 'POST',
      body: { expected_rev: expectedRev, product_id: productId },
    });
  }

  getPricingOffers(): Promise<PricingOffersResponse> {
    return this.request('/pricing/offers');
  }

  applyPricingOffer(
    expectedRev: number,
    input: PricingOfferApplyInput
  ): Promise<PricingOfferMutationResponse> {
    return this.request('/pricing/offers', {
      method: 'POST',
      body: { expected_rev: expectedRev, ...input },
    });
  }

  revertPricingOffer(expectedRev: number, offerId: string): Promise<PricingOfferMutationResponse> {
    return this.request(`/pricing/offers/${encodeURIComponent(offerId)}/revert`, {
      method: 'POST',
      body: { expected_rev: expectedRev },
    });
  }

  async uploadMedia(input: UploadMediaInput): Promise<UploadedMediaResult> {
    const contentType = contentTypeForFilename(input.filename);
    const targetPath = `assets/images/${input.filename}`;
    const upload = await this.request<MediaUploadResponse>('/media/upload', {
      method: 'POST',
      body: {
        data: input.bytes.toString('base64'),
        targetPath,
        content_type: contentType,
      },
    });
    if (!upload.staged_file) {
      throw new EbanoError(
        'ADMIN_HTTP_ERROR',
        'El admin no devolvió staged_file al subir la imagen.'
      );
    }

    const categoryKey = await this.resolveCategoryKey(input);
    const urls =
      contentType === 'image/avif'
        ? {
            variant: null,
            avif: await this.runMediaIntent('avif', upload.staged_file, targetPath, categoryKey),
          }
        : {
            variant: await this.runMediaIntent(
              'variant',
              upload.staged_file,
              targetPath,
              categoryKey
            ),
            avif: await this.runMediaIntent('avif', upload.staged_file, targetPath, categoryKey),
          };
    const imagePath = urls.variant ?? urls.avif;
    return {
      image_path: imagePath,
      image_avif_path: urls.avif,
      content_type: upload.content_type,
      size: upload.size ?? input.bytes.length,
      sha256: upload.sha256 ?? '',
    };
  }

  private async resolveCategoryKey(input: UploadMediaInput): Promise<string> {
    const explicit = input.categoryKey?.trim();
    if (explicit) return explicit;
    if (!input.productId) {
      throw new EbanoError(
        'VALIDATION_ERROR',
        'Indica category_key o product_id para que el admin ubique la imagen en su carpeta.'
      );
    }
    const product = await this.getProduct(input.productId);
    const categoryKey = product.category?.trim();
    if (!categoryKey) {
      throw new EbanoError(
        'VALIDATION_ERROR',
        `El producto "${input.productId}" no tiene categoría para ubicar la imagen.`
      );
    }
    return categoryKey;
  }

  private async runMediaIntent(
    type: 'variant' | 'avif',
    stagedFile: string,
    targetPath: string,
    categoryKey: string
  ): Promise<string> {
    const intentBody: MediaIntentCreateRequest = {
      type,
      staged_file: stagedFile,
      target_path: targetPath,
      category_key: categoryKey,
    };
    const intent = await this.request<MediaIntentResponse>('/media/intents', {
      method: 'POST',
      body: intentBody,
    });
    await this.request<MediaRunResponse>(`/media/intents/${encodeURIComponent(intent.id)}/run`, {
      method: 'POST',
    });
    await this.waitForMediaIntentSucceeded(intent.id);
    const applied = await this.request<MediaApplyResponse>(
      `/media/intents/${encodeURIComponent(intent.id)}/apply`,
      { method: 'POST' }
    );
    if (applied.status !== 'applied') {
      throw new EbanoError(
        'ADMIN_HTTP_ERROR',
        `El admin no aplicó el intent ${intent.id} (estado: ${applied.status}).`
      );
    }
    return canonicalMediaPath(type, intent.target_path ?? targetPath);
  }

  private mediaIntentOutcome(intentId: string, intent: MediaIntentResponse): 'done' | 'pending' {
    if (intent.status === 'succeeded' || intent.status === 'applied') return 'done';
    if (intent.status === 'failed') {
      const detail = intent.errors?.filter(Boolean).join('; ');
      throw new EbanoError(
        'JOB_FAILED',
        detail || `La generación de la imagen falló (intent ${intentId}).`,
        { intent_id: intentId, status: intent.status }
      );
    }
    if (intent.status === 'cancelled') {
      throw new EbanoError(
        'JOB_FAILED',
        `La generación de la imagen fue cancelada (intent ${intentId}).`,
        { intent_id: intentId, status: intent.status }
      );
    }
    return 'pending';
  }

  private async waitForMediaIntentSucceeded(intentId: string): Promise<void> {
    const deadline = Date.now() + MEDIA_INTENT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const inventory = await this.request<MediaInventoryResponse>('/media');
      const intent = inventory.intents?.find((entry) => entry.id === intentId);
      if (intent && this.mediaIntentOutcome(intentId, intent) === 'done') return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await new Promise((resolveDelay) =>
        setTimeout(resolveDelay, Math.min(MEDIA_INTENT_POLL_MS, remaining))
      );
    }
    throw new EbanoError(
      'JOB_TIMEOUT',
      `La generación de la imagen no terminó en ${MEDIA_INTENT_TIMEOUT_MS} ms (intent ${intentId}).`,
      { intent_id: intentId }
    );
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
