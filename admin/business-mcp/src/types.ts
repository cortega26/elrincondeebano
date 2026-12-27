// Contratos HTTP que el MCP consume del Content Manager.
//
// Plan 306: todo tipo API-facing se deriva del snapshot generado del OpenAPI
// del admin (`admin/content-manager/src/web/api/__generated__/openapi.d.ts`).
// Solo quedan estructurales las rutas que el OpenAPI declara como
// `Record<string, unknown>` (git, publication preview) y las que el snapshot
// no declara (health); cada excepción está marcada abajo.

import type {
  components,
  paths,
} from '../../content-manager/src/web/api/__generated__/openapi.d.ts';

type Json200<T extends { responses: Record<string, unknown> }> = T['responses'] extends {
  200: { content: { 'application/json': infer Body } };
}
  ? Body
  : never;

export type Product = components['schemas']['Product'];

export type ProductResponse = Json200<paths['/api/v1/products/{id}']['get']>;

export type ProductsPage = Json200<paths['/api/v1/products']['get']>;

export type ProductListQuery = NonNullable<paths['/api/v1/products']['get']['parameters']['query']>;

export type ProductPatch = NonNullable<
  paths['/api/v1/products/{id}']['patch']['requestBody']
>['content']['application/json']['payload'];

// Payload de creación curado por el schema zod del tool; estructuralmente es
// el request body de POST /api/v1/products (el admin completa defaults).
export type ProductCreatePayload = NonNullable<
  paths['/api/v1/products']['post']['requestBody']
>['content']['application/json'];

type ProductWriteBody = Json200<paths['/api/v1/products']['post']>;
// Envelope runtime (`command_id`, `resulting_revision`, replay `deduplicated`)
// extiende la respuesta generada; `product` puede faltar en un replay.
export interface ProductWriteResponse extends Omit<ProductWriteBody, 'product'> {
  resulting_revision: number;
  changed_fields?: string[];
  product?: Product;
  deduplicated?: boolean;
}

export type RevisionResponse = Json200<paths['/api/v1/products/revision']['get']>;

export type BootstrapResponse = Json200<paths['/api/v1/bootstrap']['get']>;

export type CategoryRegistryResponse = Json200<paths['/api/v1/categories']['get']>;

export type JobRef = Json200<paths['/api/v1/git/pull']['post']>;

export type JobsListResponse = Json200<paths['/api/v1/jobs']['get']>;

export type JobResponse = Json200<paths['/api/v1/jobs/{id}']['get']>;

export type BatchUpdateResponse = Json200<paths['/api/v1/products/batch-update']['post']>;

export type BulkChangesResponse = Json200<paths['/api/v1/products/bulk/preview']['post']>;

export type BulkApplyResponse = Json200<paths['/api/v1/products/bulk/apply']['post']>;

export type DeleteProductResponse = Json200<paths['/api/v1/products/{id}']['delete']>;

export type ChangeSetUndoResponse = Json200<paths['/api/v1/change-sets/{id}/undo']['post']>;

export type ChangeSetApplyResponse = Json200<paths['/api/v1/change-sets/{id}/apply']['post']>;

export type HistoryResponse = Json200<paths['/api/v1/history']['get']>;

export type HistoryEntry = HistoryResponse['entries'][number];

// Plan 308: pipeline de imagen canónica (upload → intent → run → apply).
export type MediaUploadRequest = NonNullable<
  paths['/api/v1/media/upload']['post']['requestBody']
>['content']['application/json'];

export type MediaUploadResponse =
  paths['/api/v1/media/upload']['post']['responses'][201]['content']['application/json'];

export type MediaIntentCreateRequest = NonNullable<
  paths['/api/v1/media/intents']['post']['requestBody']
>['content']['application/json'];

export type MediaIntentResponse =
  paths['/api/v1/media/intents']['post']['responses'][201]['content']['application/json'];

export type MediaRunResponse =
  paths['/api/v1/media/intents/{id}/run']['post']['responses'][200]['content']['application/json'];

export type MediaApplyResponse =
  paths['/api/v1/media/intents/{id}/apply']['post']['responses'][200]['content']['application/json'];

type MediaInventoryBody = Json200<paths['/api/v1/media']['get']>;
// La ruta runtime agrega `intents` al inventario (mediaUploadRoutes.ts:49-53);
// el contrato generado solo declara `items`, así que se extiende acá.
export type MediaInventoryResponse = MediaInventoryBody & {
  intents: MediaIntentResponse[];
};

// `/api/v1/health` no está declarado en el OpenAPI generado.
export interface HealthResponse {
  status: string;
  version: string;
  uptime: number;
  node: string;
  timestamp: string;
}

// Rutas que el OpenAPI generado declara como `Record<string, unknown>`: se
// conservan estructurales hasta que el contrato del admin las precise.
export interface GitStatusResponse {
  branch: string;
  dirty: boolean;
  staged: string[];
  unstaged: string[];
  untracked: string[];
  ahead: number;
  behind: number;
  hasConflicts: boolean;
  catalog_dirty: boolean;
  catalog_changes: string[];
}

export interface PreflightResult {
  ok: boolean;
  checks: Array<{ name: string; status: 'pass' | 'warn' | 'fail'; message: string }>;
  errors: string[];
  warnings: string[];
}

export type PublicationPreviewResponse = {
  preflight: PreflightResult & {
    validations?: Record<string, unknown>;
  };
  git: {
    branch: string;
    dirty: boolean;
    staged: string[];
    unstaged: string[];
    untracked: string[];
    ahead: number;
    behind: number;
    hasConflicts: boolean;
  };
};

// Plan 296 Fase 2: dominio privado de precios (API del admin).
export type PricingDocumentResponse = Json200<paths['/api/v1/pricing']['get']>;

export type PricingAuditResponse = Json200<paths['/api/v1/pricing/audit']['get']>;

export type PricingAuditQuery = NonNullable<
  paths['/api/v1/pricing/audit']['get']['parameters']['query']
>;

export type PricingCoverageResponse = Json200<paths['/api/v1/pricing/coverage']['get']>;

export type PricingProductResponse = Json200<paths['/api/v1/pricing/products/{id}']['get']>;

export type PricingSettingsResponse = Json200<paths['/api/v1/pricing/settings']['get']>;

export type PricingSettingsUpdateRequest = NonNullable<
  paths['/api/v1/pricing/settings']['put']['requestBody']
>['content']['application/json'];

export type PricingMapRequest = NonNullable<
  paths['/api/v1/pricing/map']['post']['requestBody']
>['content']['application/json'];

export type PricingRecordRequest = NonNullable<
  paths['/api/v1/pricing/record']['post']['requestBody']
>['content']['application/json'];

export type PricingProductMutationResponse = Json200<paths['/api/v1/pricing/map']['post']>;

export type PricingOffersResponse = Json200<paths['/api/v1/pricing/offers']['get']>;

export type PricingOfferApplyRequest = NonNullable<
  paths['/api/v1/pricing/offers']['post']['requestBody']
>['content']['application/json'];

export type PricingOfferMutationResponse = Json200<paths['/api/v1/pricing/offers']['post']>;

export type PricingSettingsPatch = Omit<PricingSettingsUpdateRequest, 'expected_rev'>;
export type PricingMappingInput = Omit<PricingMapRequest, 'expected_rev'>;
export type PricingRecordInput = Omit<PricingRecordRequest, 'expected_rev'>;
export type PricingOfferApplyInput = Omit<PricingOfferApplyRequest, 'expected_rev'>;

export type PricingDocument = PricingDocumentResponse;
export type PricingProduct = PricingDocumentResponse['products'][number];
export type PricingSettings = PricingDocumentResponse['settings'];
export type PricingOffer = PricingDocumentResponse['offers'][number];
export type PricingOutboxEntry = PricingDocumentResponse['outbox'][number];
export type PricingEvaluation = PricingAuditResponse['items'][number];
export type PricingSummary = PricingAuditResponse['summary'];
