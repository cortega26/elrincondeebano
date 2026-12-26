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
