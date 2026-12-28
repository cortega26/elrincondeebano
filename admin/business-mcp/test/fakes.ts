import { createHash } from 'node:crypto';
import { AdminApiError } from '../src/errors.js';
import type {
  AdminApi,
  BulkCommandInput,
  PublishInput,
  UploadMediaInput,
  UploadedMediaResult,
} from '../src/adminClient.js';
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
  PricingEvaluation,
  PricingMappingInput,
  PricingOffer,
  PricingOfferApplyInput,
  PricingOfferMutationResponse,
  PricingOffersResponse,
  PricingOutboxEntry,
  PricingProduct,
  PricingProductMutationResponse,
  PricingProductResponse,
  PricingRecordInput,
  PricingSettings,
  PricingSettingsPatch,
  PricingSettingsResponse,
  PricingSummary,
} from '../src/types.js';
import type { GhApi, MergeOptions, PrView } from '../src/ghClient.js';

export function withDerived(product: ProductResponse): ProductResponse {
  const discounted = Math.max(0, product.price - product.discount);
  return {
    ...product,
    discounted_price: discounted,
    discount_percentage:
      product.price > 0 ? Math.round((product.discount / product.price) * 100) : 0,
  };
}

export function makeProduct(overrides: Partial<ProductResponse> = {}): ProductResponse {
  const base: ProductResponse = {
    id: 'p1',
    name: 'Toalla Nova',
    description: 'Toalla de papel 2 rollos',
    price: 2000,
    discount: 200,
    stock: true,
    category: 'aseo',
    image_path: 'assets/images/toalla-nova.webp',
    image_avif_path: 'assets/images/toalla-nova.avif',
    order: 0,
    is_archived: false,
    rev: 3,
    field_last_modified: {},
    discounted_price: 1800,
    discount_percentage: 10,
  };
  return withDerived(Object.assign({}, base, overrides));
}

export function makeJob(overrides: Partial<JobResponse> = {}): JobResponse {
  return {
    id: 'job-1',
    type: 'publication',
    status: 'completed',
    progress: 100,
    result: { commit: 'abc1234', pushed: false },
    ...overrides,
  };
}

const PRICING_NOW = '2026-12-27T12:00:00.000Z';
const PRICING_STATES = [
  'bajo_costo',
  'bajo_piso',
  'riesgo_fin_promo',
  'dato_vencido',
  'sin_mapeo',
  'no_comparable',
  'ok',
] as const;

function fakeFloor(cost: number, settings: PricingSettings): number {
  return Math.ceil((cost * (100 + settings.min_markup_percent)) / 100) + settings.fixed_fee_clp;
}

function fakeEvaluation(
  product: ProductResponse,
  item: PricingProduct | undefined,
  settings: PricingSettings
): PricingEvaluation {
  const effective = Math.max(0, product.price - product.discount);
  const mapped = Boolean(item && item.competitor_source !== 'none');
  const regularPrice = mapped ? (item?.competitor_regular_price ?? null) : null;
  const promoPrice = mapped ? (item?.competitor_promo_price ?? null) : null;
  const promoEnd = item?.promo_ends_at ? Date.parse(item.promo_ends_at) : NaN;
  const promoActive =
    promoPrice !== null &&
    (!item?.promo_ends_at || !Number.isFinite(promoEnd) || promoEnd > Date.parse(PRICING_NOW));
  let cost: number | null = null;
  if (item) {
    cost =
      item.cost_source === 'lider'
        ? promoActive
          ? promoPrice
          : regularPrice
        : (item.landed_cost ?? item.manual_cost);
  }
  const floor = cost !== null ? fakeFloor(cost, settings) : null;
  const regularFloor = regularPrice !== null ? fakeFloor(regularPrice, settings) : null;
  const margin = cost !== null ? effective - cost : null;
  const maxDiscount = floor !== null ? Math.max(0, effective - floor) : null;
  const savings =
    promoActive && regularPrice !== null && promoPrice !== null
      ? Math.max(0, regularPrice - promoPrice)
      : 0;
  const offer100 = effective - savings;
  const offerAggressive = floor !== null ? Math.max(offer100, floor) : null;
  const offerSustainable = regularFloor !== null ? Math.max(offer100, regularFloor) : null;
  const risk =
    promoActive &&
    offerAggressive !== null &&
    regularFloor !== null &&
    offerAggressive < regularFloor;
  const comparable = mapped && regularPrice !== null && cost !== null;
  const updatedAt = item?.competitor_updated_at ? Date.parse(item.competitor_updated_at) : NaN;
  const stale =
    mapped &&
    cost !== null &&
    (!Number.isFinite(updatedAt) ||
      Date.parse(PRICING_NOW) - updatedAt > settings.stale_after_days * 86_400_000);
  const warnings: PricingEvaluation['warnings'] = [];
  if (promoPrice !== null && !item?.promo_ends_at) warnings.push('vigencia_desconocida');
  if (regularFloor !== null && effective < regularFloor) warnings.push('precio_bajo_piso_regular');
  if (
    promoActive &&
    regularFloor !== null &&
    offerSustainable !== null &&
    offerSustainable >= effective
  ) {
    warnings.push('sin_oferta_sostenible');
  }
  if (margin !== null && margin < 0) warnings.push('margen_negativo');
  let state: PricingEvaluation['state'];
  if (cost === null) state = 'sin_mapeo';
  else if (margin !== null && margin < 0) state = 'bajo_costo';
  else if (floor !== null && effective < floor) state = 'bajo_piso';
  else if (risk) state = 'riesgo_fin_promo';
  else if (stale) state = 'dato_vencido';
  else if (!comparable) state = 'no_comparable';
  else state = 'ok';
  return {
    product_id: product.id ?? product.sku ?? product.name,
    name: product.name,
    category: product.category,
    price: product.price,
    discount: product.discount,
    effective_price: effective,
    cost,
    floor,
    regular_floor: regularFloor,
    margin,
    max_discount: maxDiscount,
    competitor_savings: savings,
    offer_100: offer100,
    offer_aggressive: offerAggressive,
    offer_sustainable: offerSustainable,
    promo_active: promoActive,
    risk_end_of_promo: risk,
    state,
    warnings,
    mapped,
    comparable,
    stale,
    cost_source: item?.cost_source ?? null,
    competitor_source: item?.competitor_source ?? null,
    pack_quantity: item?.pack_quantity ?? null,
    unit: item?.unit ?? null,
  };
}

function fakeSummary(evaluations: PricingEvaluation[]): PricingSummary {
  const byState = Object.fromEntries(PRICING_STATES.map((state) => [state, 0])) as Record<
    PricingEvaluation['state'],
    number
  >;
  let withCost = 0;
  let mapped = 0;
  let comparable = 0;
  let fresh = 0;
  let stale = 0;
  let marginSum = 0;
  let marginCount = 0;
  for (const evaluation of evaluations) {
    byState[evaluation.state] += 1;
    if (evaluation.cost !== null) withCost += 1;
    if (evaluation.mapped) mapped += 1;
    if (evaluation.comparable) comparable += 1;
    if (evaluation.comparable && !evaluation.stale) fresh += 1;
    if (evaluation.stale) stale += 1;
    if (evaluation.margin !== null) {
      marginSum += evaluation.margin;
      marginCount += 1;
    }
  }
  return {
    total: evaluations.length,
    with_cost: withCost,
    mapped,
    comparable,
    fresh,
    stale,
    by_state: byState,
    average_margin: marginCount > 0 ? Math.round(marginSum / marginCount) : null,
  };
}

export interface CallLog {
  method: string;
  args: unknown[];
}

export class FakeAdmin implements AdminApi {
  products: ProductResponse[];
  categories: CategoryRegistryResponse = {
    rev: 1,
    nav_groups: [{ key: 'hogar' }],
    categories: [
      { id: 'c1', key: 'aseo', slug: 'aseo' },
      { id: 'c2', key: 'cocina', slug: 'cocina' },
    ],
  };
  history: HistoryResponse = {
    total_products: 1,
    products_with_history: 1,
    entries: [
      {
        product_id: 'p1',
        product_name: 'Toalla Nova',
        field: 'price',
        before: 1900,
        after: 2000,
        rev: 3,
        change_set_id: 'cs-1',
      },
    ],
  };
  git: GitStatusResponse = {
    branch: 'main',
    dirty: true,
    staged: ['data/product_data.json'],
    unstaged: [],
    untracked: [],
    ahead: 1,
    behind: 0,
    hasConflicts: false,
    catalog_dirty: true,
    catalog_changes: ['data/product_data.json'],
  };
  jobs: JobResponse[] = [makeJob()];
  nextJob: Partial<JobResponse> = {};
  updateConflicts = 0;
  calls: CallLog[] = [];
  pricingRev = 0;
  pricingSettings: PricingSettings = {
    min_markup_percent: 20,
    fixed_fee_clp: 500,
    stale_after_days: 7,
  };
  pricingProducts: PricingProduct[] = [];
  pricingOffers: PricingOffer[] = [];
  pricingOutbox: PricingOutboxEntry[] = [];

  constructor(products: ProductResponse[] = [makeProduct()]) {
    this.products = products;
  }

  private record(method: string, ...args: unknown[]): void {
    this.calls.push({ method, args });
  }

  private find(id: string): ProductResponse {
    const product = this.products.find((entry) => entry.id === id || entry.sku === id);
    if (!product) {
      throw new AdminApiError(404, 'NOT_FOUND', `Product "${id}" not found`);
    }
    return product;
  }

  async health(): Promise<HealthResponse> {
    this.record('health');
    return {
      status: 'ok',
      version: '1.0.0',
      uptime: 12,
      node: '24',
      timestamp: '2026-12-03T00:00:00.000Z',
    };
  }

  async bootstrap(): Promise<BootstrapResponse> {
    this.record('bootstrap');
    return {
      capabilities: {
        products: true,
        categories: true,
        storefront: true,
        media: true,
        changes: true,
        publication: true,
        sync: true,
      },
      revision: { products: 4, last_updated: '2026-12-03T00:00:00.000Z' },
      counts: {
        products: this.products.length,
        categories: this.categories.categories.length,
        nav_groups: this.categories.nav_groups.length,
        bundles: 0,
      },
    };
  }

  async getRevision(): Promise<RevisionResponse> {
    this.record('getRevision');
    return { rev: 4, last_updated: '2026-12-03T00:00:00.000Z' };
  }

  async listProducts(query: ProductListQuery = {}): Promise<ProductsPage> {
    this.record('listProducts', query);
    let items = [...this.products];
    if (query.archived !== undefined) {
      items = items.filter((product) => product.is_archived === query.archived);
    }
    if (query.out_of_stock === true) items = items.filter((product) => !product.stock);
    if (query.category) items = items.filter((product) => product.category === query.category);
    if (query.q) {
      const needle = query.q.toLowerCase();
      items = items.filter((product) =>
        [product.name, product.description, product.category]
          .join(' ')
          .toLowerCase()
          .includes(needle)
      );
    }
    if (query.min_price !== undefined) {
      items = items.filter((product) => product.price >= query.min_price!);
    }
    if (query.max_price !== undefined) {
      items = items.filter((product) => product.price <= query.max_price!);
    }
    if (query.discounted_only) items = items.filter((product) => product.discount > 0);

    const page = query.page ?? 1;
    const limit = query.limit ?? 200;
    const start = (page - 1) * limit;
    return { page, limit, total: items.length, items: items.slice(start, start + limit) };
  }

  async getProduct(id: string): Promise<ProductResponse> {
    this.record('getProduct', id);
    return this.find(id);
  }

  async getCategories(): Promise<CategoryRegistryResponse> {
    this.record('getCategories');
    return this.categories;
  }

  async getHistory(): Promise<HistoryResponse> {
    this.record('getHistory');
    return this.history;
  }

  async createProduct(
    payload: ProductCreatePayload,
    commandId?: string
  ): Promise<ProductWriteResponse> {
    this.record('createProduct', payload, commandId);
    const product = makeProduct({
      id: `p${this.products.length + 1}`,
      name: payload.name,
      description: payload.description ?? '',
      price: payload.price,
      discount: payload.discount ?? 0,
      stock: payload.stock ?? true,
      category: payload.category ?? 'otros',
      image_path: payload.image_path ?? '',
      image_avif_path: payload.image_avif_path ?? '',
      rev: 1,
    });
    this.products.push(product);
    return {
      command_id: commandId ?? 'cmd-create',
      status: 'applied',
      resulting_revision: 5,
      changed_fields: ['name', 'price'],
      product,
    };
  }

  async updateProduct(
    id: string,
    baseRevision: number,
    changes: ProductPatch,
    commandId?: string
  ): Promise<ProductWriteResponse> {
    this.record('updateProduct', id, baseRevision, changes, commandId);
    if (this.updateConflicts > 0) {
      this.updateConflicts -= 1;
      throw new AdminApiError(409, 'STALE_REV', 'La revisión cambió', {
        current_revision: baseRevision + 1,
      });
    }
    const product = this.find(id);
    if (product.rev !== baseRevision) {
      throw new AdminApiError(409, 'STALE_REV', 'La revisión cambió');
    }
    Object.assign(product, changes, { rev: product.rev + 1 });
    const updated = withDerived(product);
    Object.assign(product, updated);
    return {
      command_id: commandId ?? 'cmd-update',
      status: 'applied',
      resulting_revision: 6,
      changed_fields: Object.keys(changes),
      product,
    };
  }

  async batchUpdate(
    updates: Array<{ id: string; rev: number; patch: ProductPatch }>,
    commandId?: string
  ): Promise<BatchUpdateResponse> {
    this.record('batchUpdate', updates, commandId);
    for (const update of updates) {
      await this.updateProduct(update.id, update.rev, update.patch, commandId);
    }
    return {
      command_id: commandId ?? 'cmd-batch',
      status: 'applied',
      resulting_revision: 6,
      applied: updates.length,
    };
  }

  async bulkPreview(input: BulkCommandInput): Promise<BulkChangesResponse> {
    this.record('bulkPreview', input);
    return {
      command_id: input.command_id,
      status: 'preview',
      action: input.action,
      changes: input.product_ids.map((id) => ({ id, before: 0, after: input.value })),
      total_changes: input.product_ids.length,
    };
  }

  async bulkApply(input: BulkCommandInput): Promise<BulkApplyResponse> {
    this.record('bulkApply', input);
    return {
      command_id: input.command_id,
      status: 'applied',
      resulting_revision: 7,
      changed: input.product_ids.length,
      skipped: 0,
      changes: input.product_ids.map((id) => ({ id, before: 0, after: input.value })),
    };
  }

  async deleteProduct(id: string, baseRevision: number): Promise<DeleteProductResponse> {
    this.record('deleteProduct', id, baseRevision);
    this.products = this.products.filter((product) => product.id !== id);
    return { status: 'purged', command_id: 'cs-delete', resulting_revision: 8 };
  }

  async undoChangeSet(id: string): Promise<ChangeSetUndoResponse> {
    this.record('undoChangeSet', id);
    const now = '2026-12-03T00:00:00.000Z';
    return {
      status: 'created',
      undo_change_set_id: 'cs-undo',
      change_set: {
        id: 'cs-undo',
        status: 'draft',
        created_at: now,
        updated_at: now,
        product_ops: [],
        category_ops: [],
      },
    };
  }

  async applyChangeSet(id: string): Promise<ChangeSetApplyResponse> {
    this.record('applyChangeSet', id);
    return { status: 'applied', applied: 1, resulting_revision: 9, change_set_id: id };
  }

  async gitStatus(): Promise<GitStatusResponse> {
    this.record('gitStatus');
    return this.git;
  }

  async pull(): Promise<JobRef> {
    this.record('pull');
    this.jobs.push(makeJob({ id: 'job-pull', type: 'git-pull' }));
    return { job_id: 'job-pull', status: 'scheduled' };
  }

  async pushPending(): Promise<JobRef> {
    this.record('pushPending');
    this.jobs.push(makeJob({ id: 'job-push', type: 'git-push' }));
    return { job_id: 'job-push', status: 'scheduled' };
  }

  async publicationPreview(): Promise<PublicationPreviewResponse> {
    this.record('publicationPreview');
    return {
      preflight: {
        ok: true,
        checks: [{ name: 'branch', status: 'pass', message: 'rama feature/x' }],
        errors: [],
        warnings: [],
        validations: { products: { ok: true } },
      },
      git: {
        branch: this.git.branch,
        dirty: this.git.dirty,
        staged: this.git.staged,
        unstaged: this.git.unstaged,
        untracked: this.git.untracked,
        ahead: this.git.ahead,
        behind: this.git.behind,
        hasConflicts: this.git.hasConflicts,
      },
    };
  }

  async publish(input: PublishInput): Promise<JobRef> {
    this.record('publish', input);
    const id = this.nextJob.id ?? 'job-publish';
    this.jobs.push(makeJob({ id, type: 'publication', ...this.nextJob }));
    return { job_id: id, status: 'scheduled' };
  }

  async getJob(id: string): Promise<JobResponse> {
    this.record('getJob', id);
    const job = this.jobs.find((entry) => entry.id === id);
    if (!job) throw new AdminApiError(404, 'NOT_FOUND', `Job ${id} not found`);
    return job;
  }

  async listJobs(): Promise<JobsListResponse> {
    this.record('listJobs');
    return {
      jobs: this.jobs.filter((job) => job.status === 'pending' || job.status === 'running'),
      recovered: [],
      missed: [],
    };
  }

  private pricingDocument(): PricingDocumentResponse {
    return {
      schema_version: 1,
      rev: this.pricingRev,
      updated_at: PRICING_NOW,
      settings: { ...this.pricingSettings },
      products: structuredClone(this.pricingProducts),
      offers: structuredClone(this.pricingOffers),
      outbox: structuredClone(this.pricingOutbox),
    };
  }

  private requirePricingRev(expectedRev: number): void {
    if (this.pricingRev !== expectedRev) {
      throw new AdminApiError(
        409,
        'REV_CONFLICT',
        `La revisión de pricing cambió (actual: ${this.pricingRev})`,
        { current_rev: this.pricingRev }
      );
    }
  }

  private canonicalProductId(productId: string): string {
    const product = this.find(productId);
    return product.id ?? product.sku ?? product.name;
  }

  private evaluations(includeArchived = false): PricingEvaluation[] {
    const source = includeArchived
      ? this.products
      : this.products.filter((product) => !product.is_archived);
    return source.map((product) => {
      const id = product.id ?? product.sku ?? product.name;
      return fakeEvaluation(
        product,
        this.pricingProducts.find((item) => item.product_id === id),
        this.pricingSettings
      );
    });
  }

  async getPricing(): Promise<PricingDocumentResponse> {
    this.record('getPricing');
    return this.pricingDocument();
  }

  async getPricingAudit(query: PricingAuditQuery = {}): Promise<PricingAuditResponse> {
    this.record('getPricingAudit', query);
    const evaluations = this.evaluations(query.include_archived === true);
    const filtered = evaluations.filter(
      (item) =>
        (!query.state || item.state === query.state) &&
        (!query.category || item.category === query.category)
    );
    const limit = query.limit ?? 100;
    return {
      rev: this.pricingRev,
      generated_at: PRICING_NOW,
      settings: { ...this.pricingSettings },
      summary: fakeSummary(evaluations),
      items: filtered.slice(0, limit),
      total_filtered: filtered.length,
    };
  }

  async getPricingCoverage(): Promise<PricingCoverageResponse> {
    this.record('getPricingCoverage');
    const active = this.products.filter((product) => !product.is_archived);
    const evaluations = this.evaluations(false);
    const groups = new Map<string, PricingEvaluation[]>();
    for (const evaluation of evaluations) {
      const category = evaluation.category.trim() || '(sin categoría)';
      const bucket = groups.get(category);
      if (bucket) bucket.push(evaluation);
      else groups.set(category, [evaluation]);
    }
    const byCategory = [...groups.entries()]
      .map(([category, items]) => ({ category, summary: fakeSummary(items) }))
      .sort((left, right) => left.category.localeCompare(right.category, 'es'));
    return {
      rev: this.pricingRev,
      generated_at: PRICING_NOW,
      summary: fakeSummary(evaluations),
      by_category: byCategory,
      active_products: active.length,
      total_catalog: this.products.length,
    };
  }

  async getPricingProduct(productId: string): Promise<PricingProductResponse> {
    this.record('getPricingProduct', productId);
    const product = this.find(productId);
    const canonical = product.id ?? product.sku ?? product.name;
    const item = this.pricingProducts.find((entry) => entry.product_id === canonical) ?? null;
    return {
      rev: this.pricingRev,
      product: {
        id: product.id ?? null,
        sku: product.sku ?? null,
        name: product.name,
        category: product.category,
        price: product.price,
        discount: product.discount,
        stock: product.stock,
        is_archived: product.is_archived,
      },
      pricing: item ? structuredClone(item) : null,
      evaluation: fakeEvaluation(product, item ?? undefined, this.pricingSettings),
      offers: structuredClone(this.pricingOffers.filter((offer) => offer.product_id === canonical)),
    };
  }

  async getPricingSettings(): Promise<PricingSettingsResponse> {
    this.record('getPricingSettings');
    return { rev: this.pricingRev, settings: { ...this.pricingSettings } };
  }

  async updatePricingSettings(
    expectedRev: number,
    input: PricingSettingsPatch
  ): Promise<PricingSettingsResponse> {
    this.record('updatePricingSettings', expectedRev, input);
    this.requirePricingRev(expectedRev);
    const defined = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined)
    );
    this.pricingSettings = { ...this.pricingSettings, ...defined };
    this.pricingRev += 1;
    return { rev: this.pricingRev, settings: { ...this.pricingSettings } };
  }

  private upsertPricing(
    input: PricingMappingInput | PricingRecordInput,
    forceManualSource: boolean
  ): PricingProductMutationResponse {
    const product = this.find(input.product_id);
    const canonical = product.id ?? product.sku ?? product.name;
    const index = this.pricingProducts.findIndex((item) => item.product_id === canonical);
    const base: PricingProduct =
      index >= 0
        ? this.pricingProducts[index]
        : {
            product_id: canonical,
            cost_source: 'manual',
            manual_cost: null,
            landed_cost: null,
            tax_included: true,
            pack_quantity: 1,
            unit: 'unidad',
            competitor_source: 'none',
            competitor_name: null,
            competitor_ean: null,
            competitor_sku: null,
            competitor_url: null,
            competitor_regular_price: null,
            competitor_promo_price: null,
            promo_type: 'none',
            promo_limit_qty: null,
            promo_ends_at: null,
            competitor_updated_at: null,
            notes: null,
          };
    const defined = Object.fromEntries(
      Object.entries(input).filter(([key, value]) => key !== 'product_id' && value !== undefined)
    );
    const competitorTouched = Object.keys(defined).some(
      (key) => key.startsWith('competitor_') || key.startsWith('promo_')
    );
    const next = { ...base, ...defined, product_id: canonical } as PricingProduct;
    if (forceManualSource && defined.competitor_source === undefined) {
      next.competitor_source = 'manual';
    }
    if (competitorTouched || forceManualSource) {
      if (!('competitor_updated_at' in defined)) {
        next.competitor_updated_at = next.competitor_source === 'none' ? null : PRICING_NOW;
      }
    }
    if (index >= 0) this.pricingProducts[index] = next;
    else this.pricingProducts.push(next);
    this.pricingRev += 1;
    return { rev: this.pricingRev, product: structuredClone(next) };
  }

  async mapPricingProduct(
    expectedRev: number,
    input: PricingMappingInput
  ): Promise<PricingProductMutationResponse> {
    this.record('mapPricingProduct', expectedRev, input);
    this.requirePricingRev(expectedRev);
    return this.upsertPricing(input, true);
  }

  async recordPricingProduct(
    expectedRev: number,
    input: PricingRecordInput
  ): Promise<PricingProductMutationResponse> {
    this.record('recordPricingProduct', expectedRev, input);
    this.requirePricingRev(expectedRev);
    return this.upsertPricing(input, false);
  }

  async unmapPricingProduct(
    expectedRev: number,
    productId: string
  ): Promise<PricingProductMutationResponse> {
    this.record('unmapPricingProduct', expectedRev, productId);
    this.requirePricingRev(expectedRev);
    const canonical = this.canonicalProductId(productId);
    const index = this.pricingProducts.findIndex((item) => item.product_id === canonical);
    if (index < 0) throw new AdminApiError(404, 'NOT_FOUND', `Producto "${productId}" sin mapeo`);
    const cleared: PricingProduct = {
      ...this.pricingProducts[index],
      competitor_source: 'none',
      competitor_name: null,
      competitor_ean: null,
      competitor_sku: null,
      competitor_url: null,
      competitor_regular_price: null,
      competitor_promo_price: null,
      promo_type: 'none',
      promo_limit_qty: null,
      promo_ends_at: null,
      competitor_updated_at: null,
    };
    let product: PricingProduct | null = cleared;
    if (cleared.manual_cost === null && cleared.landed_cost === null) {
      this.pricingProducts.splice(index, 1);
      product = null;
    } else {
      this.pricingProducts[index] = cleared;
    }
    this.pricingRev += 1;
    return { rev: this.pricingRev, product: product ? structuredClone(product) : null };
  }

  async getPricingOffers(): Promise<PricingOffersResponse> {
    this.record('getPricingOffers');
    return {
      rev: this.pricingRev,
      offers: structuredClone(this.pricingOffers),
      outbox: structuredClone(this.pricingOutbox),
    };
  }

  async applyPricingOffer(
    expectedRev: number,
    input: PricingOfferApplyInput
  ): Promise<PricingOfferMutationResponse> {
    this.record('applyPricingOffer', expectedRev, input);
    this.requirePricingRev(expectedRev);
    const product = this.find(input.product_id);
    const canonical = product.id ?? product.sku ?? product.name;
    if (!Number.isInteger(input.discount) || input.discount < 0 || input.discount > product.price) {
      throw new AdminApiError(422, 'VALIDATION_ERROR', 'Descuento inválido');
    }
    if (input.expires_at !== undefined && input.expires_at !== null) {
      const expiresMs = Date.parse(input.expires_at);
      if (!Number.isFinite(expiresMs) || expiresMs <= Date.parse(PRICING_NOW)) {
        throw new AdminApiError(
          422,
          'VALIDATION_ERROR',
          'expires_at debe ser una fecha ISO futura de la oferta'
        );
      }
    }
    const offerId = `offer-${this.pricingOffers.length + 1}`;
    const offer: PricingOffer = {
      offer_id: offerId,
      product_id: canonical,
      status: 'applied',
      discount: input.discount,
      previous_discount: product.discount,
      catalog_rev_at_apply: 1,
      created_at: PRICING_NOW,
      updated_at: PRICING_NOW,
      applied_at: PRICING_NOW,
      expires_at: input.expires_at ?? null,
      reverted_at: null,
      error: null,
    };
    product.discount = input.discount;
    Object.assign(product, withDerived(product));
    this.pricingOffers.push(offer);
    this.pricingOutbox.push({
      id: `outbox-${offerId}`,
      offer_id: offerId,
      action: 'apply_offer',
      status: 'done',
      attempts: 1,
      created_at: PRICING_NOW,
      updated_at: PRICING_NOW,
      error: null,
    });
    this.pricingRev += 1;
    return { rev: this.pricingRev, offer: structuredClone(offer) };
  }

  async revertPricingOffer(
    expectedRev: number,
    offerId: string
  ): Promise<PricingOfferMutationResponse> {
    this.record('revertPricingOffer', expectedRev, offerId);
    this.requirePricingRev(expectedRev);
    const offer = this.pricingOffers.find((entry) => entry.offer_id === offerId);
    if (!offer) throw new AdminApiError(404, 'NOT_FOUND', `Oferta "${offerId}" no encontrada`);
    if (offer.status !== 'applied' && offer.status !== 'expired') {
      throw new AdminApiError(
        409,
        'OFFER_STATE',
        `Solo una oferta aplicada/expirada puede revertirse (estado: ${offer.status})`
      );
    }
    const product = this.find(offer.product_id);
    if (product.discount !== offer.discount) {
      throw new AdminApiError(
        409,
        'OFFER_CONFLICT',
        `El descuento actual (${product.discount}) no coincide con la oferta (${offer.discount})`
      );
    }
    product.discount = offer.previous_discount;
    Object.assign(product, withDerived(product));
    offer.status = 'reverted';
    offer.reverted_at = PRICING_NOW;
    offer.updated_at = PRICING_NOW;
    this.pricingOutbox.push({
      id: `outbox-revert-${offerId}`,
      offer_id: offerId,
      action: 'revert_offer',
      status: 'done',
      attempts: 1,
      created_at: PRICING_NOW,
      updated_at: PRICING_NOW,
      error: null,
    });
    this.pricingRev += 1;
    return { rev: this.pricingRev, offer: structuredClone(offer) };
  }

  async uploadMedia(input: UploadMediaInput): Promise<UploadedMediaResult> {
    this.record('uploadMedia', input);
    const dot = input.filename.lastIndexOf('.');
    const extension = input.filename.slice(dot + 1).toLowerCase();
    const category =
      input.categoryKey?.trim() ||
      (input.productId ? this.find(input.productId).category : 'otros');
    const safeCategory = category.replace(/[^A-Za-z0-9_-]+/g, '-') || 'otros';
    const base =
      input.filename
        .slice(0, dot)
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .toLowerCase() || 'imagen';
    const sha256 = createHash('sha256').update(input.bytes).digest('hex');
    const contentType =
      extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : `image/${extension}`;
    if (extension === 'avif') {
      const avifPath = `assets/images/${safeCategory}/${base}.avif`;
      return {
        image_path: avifPath,
        image_avif_path: avifPath,
        content_type: contentType,
        size: input.bytes.length,
        sha256,
      };
    }
    return {
      image_path: `assets/images/${safeCategory}/${base}-480.webp`,
      image_avif_path: `assets/images/${safeCategory}/${base}.avif`,
      content_type: contentType,
      size: input.bytes.length,
      sha256,
    };
  }
}

export class FakeGh implements GhApi {
  pr: PrView;
  mergeOutput = 'Pull request merged';
  calls: CallLog[] = [];

  constructor(pr: Partial<PrView> = {}) {
    this.pr = {
      number: 7,
      state: 'OPEN',
      isDraft: false,
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'CLEAN',
      reviewDecision: 'APPROVED',
      statusCheckRollup: [
        {
          __typename: 'CheckRun',
          name: 'ci',
          status: 'COMPLETED',
          conclusion: 'SUCCESS',
        },
      ],
      headRefName: 'catalog/toalla',
      headRefOid: 'abc1234def5678',
      baseRefName: 'main',
      url: 'https://github.com/o/r/pull/7',
      ...pr,
    };
  }

  async view(prNumber: number): Promise<PrView> {
    this.calls.push({ method: 'view', args: [prNumber] });
    return { ...this.pr, number: prNumber };
  }

  async merge(prNumber: number, options: MergeOptions): Promise<string> {
    this.calls.push({ method: 'merge', args: [prNumber, options] });
    return this.mergeOutput;
  }
}
