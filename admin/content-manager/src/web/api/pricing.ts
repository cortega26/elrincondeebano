// Plan 296 Fase 2: slice de precios del ContentManagerClient (sobre el core
// único de requestCore.ts — sin fetch propio). Tipos derivados del OpenAPI
// generado (plan 214/306): el contrato cliente-servidor no se duplica a mano.
import type { paths } from './__generated__/openapi.d.ts';
import type { ApiRequestFn } from './requestCore.ts';

type JsonResponse<T extends { responses: Record<string, unknown> }> = T['responses'] extends {
  200: { content: { 'application/json': infer Body } };
}
  ? Body
  : never;

type RequestBody<T extends { requestBody?: unknown }> =
  NonNullable<T['requestBody']> extends { content: { 'application/json': infer Body } }
    ? Body
    : never;

export type PricingDocumentResponse = JsonResponse<paths['/api/v1/pricing']['get']>;

export type PricingAuditResponse = JsonResponse<paths['/api/v1/pricing/audit']['get']>;

export type PricingAuditQuery = NonNullable<
  paths['/api/v1/pricing/audit']['get']['parameters']['query']
>;

export type PricingCoverageResponse = JsonResponse<paths['/api/v1/pricing/coverage']['get']>;

export type PricingProductDetailResponse = JsonResponse<
  paths['/api/v1/pricing/products/{id}']['get']
>;

export type PricingSettingsResponse = JsonResponse<paths['/api/v1/pricing/settings']['get']>;

export type PricingSettingsUpdateInput = Omit<
  RequestBody<paths['/api/v1/pricing/settings']['put']>,
  'expected_rev'
>;

export type PricingProductInput = Omit<
  RequestBody<paths['/api/v1/pricing/map']['post']>,
  'expected_rev'
>;

export type PricingProductMutationResponse = JsonResponse<paths['/api/v1/pricing/map']['post']>;

export type PricingImportResponse = JsonResponse<paths['/api/v1/pricing/import']['post']>;

export type PricingOffersResponse = JsonResponse<paths['/api/v1/pricing/offers']['get']>;

export type PricingOfferApplyInput = Omit<
  RequestBody<paths['/api/v1/pricing/offers']['post']>,
  'expected_rev'
>;

export type PricingOfferMutationResponse = JsonResponse<paths['/api/v1/pricing/offers']['post']>;

export type PricingReconcileResponse = JsonResponse<
  paths['/api/v1/pricing/offers/reconcile']['post']
>;

export type PricingEvaluation = PricingAuditResponse['items'][number];
export type PricingProductEntry = PricingDocumentResponse['products'][number];
export type PricingOffer = PricingOffersResponse['offers'][number];
export type PricingOutboxEntry = PricingOffersResponse['outbox'][number];

export type PricingState = PricingEvaluation['state'];

function toQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  return params.toString();
}

export async function getPricing(request: ApiRequestFn): Promise<PricingDocumentResponse> {
  return request<PricingDocumentResponse>('/pricing', { cache: 'no-store' });
}

export async function getPricingAudit(
  request: ApiRequestFn,
  query: PricingAuditQuery = {}
): Promise<PricingAuditResponse> {
  const qs = toQueryString(query as Record<string, unknown>);
  return request<PricingAuditResponse>(`/pricing/audit${qs ? `?${qs}` : ''}`, {
    cache: 'no-store',
  });
}

export async function getPricingCoverage(request: ApiRequestFn): Promise<PricingCoverageResponse> {
  return request<PricingCoverageResponse>('/pricing/coverage', { cache: 'no-store' });
}

export async function getPricingProduct(
  request: ApiRequestFn,
  productId: string
): Promise<PricingProductDetailResponse> {
  return request<PricingProductDetailResponse>(
    `/pricing/products/${encodeURIComponent(productId)}`,
    { cache: 'no-store' }
  );
}

export async function getPricingSettings(request: ApiRequestFn): Promise<PricingSettingsResponse> {
  return request<PricingSettingsResponse>('/pricing/settings', { cache: 'no-store' });
}

export async function updatePricingSettings(
  request: ApiRequestFn,
  expectedRev: number,
  input: PricingSettingsUpdateInput
): Promise<PricingSettingsResponse> {
  return request<PricingSettingsResponse>('/pricing/settings', {
    method: 'PUT',
    body: JSON.stringify({ expected_rev: expectedRev, ...input }),
  });
}

export async function mapPricingProduct(
  request: ApiRequestFn,
  expectedRev: number,
  input: PricingProductInput
): Promise<PricingProductMutationResponse> {
  return request<PricingProductMutationResponse>('/pricing/map', {
    method: 'POST',
    body: JSON.stringify({ expected_rev: expectedRev, ...input }),
  });
}

export async function recordPricingProduct(
  request: ApiRequestFn,
  expectedRev: number,
  input: PricingProductInput
): Promise<PricingProductMutationResponse> {
  return request<PricingProductMutationResponse>('/pricing/record', {
    method: 'POST',
    body: JSON.stringify({ expected_rev: expectedRev, ...input }),
  });
}

export async function unmapPricingProduct(
  request: ApiRequestFn,
  expectedRev: number,
  productId: string
): Promise<PricingProductMutationResponse> {
  return request<PricingProductMutationResponse>('/pricing/unmap', {
    method: 'POST',
    body: JSON.stringify({ expected_rev: expectedRev, product_id: productId }),
  });
}

export async function importPricingCsv(
  request: ApiRequestFn,
  expectedRev: number,
  csv: string,
  replace = false
): Promise<PricingImportResponse> {
  return request<PricingImportResponse>('/pricing/import', {
    method: 'POST',
    body: JSON.stringify({ expected_rev: expectedRev, csv, replace }),
  });
}

export async function exportPricingCsv(request: ApiRequestFn): Promise<Response> {
  return request<Response>('/pricing/export.csv', undefined, { rawResponse: true });
}

export async function getPricingOffers(request: ApiRequestFn): Promise<PricingOffersResponse> {
  return request<PricingOffersResponse>('/pricing/offers', { cache: 'no-store' });
}

export async function applyPricingOffer(
  request: ApiRequestFn,
  expectedRev: number,
  input: PricingOfferApplyInput
): Promise<PricingOfferMutationResponse> {
  return request<PricingOfferMutationResponse>('/pricing/offers', {
    method: 'POST',
    body: JSON.stringify({ expected_rev: expectedRev, ...input }),
  });
}

export async function revertPricingOffer(
  request: ApiRequestFn,
  expectedRev: number,
  offerId: string
): Promise<PricingOfferMutationResponse> {
  return request<PricingOfferMutationResponse>(
    `/pricing/offers/${encodeURIComponent(offerId)}/revert`,
    {
      method: 'POST',
      body: JSON.stringify({ expected_rev: expectedRev }),
    }
  );
}

export async function reconcilePricingOffers(
  request: ApiRequestFn,
  expectedRev: number
): Promise<PricingReconcileResponse> {
  return request<PricingReconcileResponse>('/pricing/offers/reconcile', {
    method: 'POST',
    body: JSON.stringify({ expected_rev: expectedRev }),
  });
}
