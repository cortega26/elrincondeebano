// Contratos HTTP que el MCP consume del Content Manager. Son deliberadamente
// estructurales: el admin sigue siendo la fuente de verdad y este paquete no
// importa su código (evita acoplar el build del MCP al árbol del admin).

export interface HealthResponse {
  status: string;
  version: string;
  uptime: number;
  node: string;
  timestamp: string;
}

export interface BootstrapResponse {
  capabilities: Record<string, boolean>;
  revision: { products: number; last_updated: string };
  counts: { products: number; categories: number; nav_groups: number; bundles: number };
}

export interface Product {
  id?: string;
  sku?: string;
  slug?: string;
  name: string;
  description: string;
  price: number;
  discount: number;
  stock: boolean;
  category: string;
  image_path?: string;
  image_avif_path?: string;
  order: number;
  is_archived: boolean;
  rev: number;
  brand?: string;
}

export interface ProductResponse extends Product {
  discounted_price: number;
  discount_percentage: number;
}

export interface ProductsPage {
  page: number;
  limit: number;
  total: number;
  items: ProductResponse[];
}

export interface ProductCreatePayload {
  name: string;
  description?: string;
  price: number;
  discount?: number;
  stock?: boolean;
  category?: string;
  image_path?: string;
  image_avif_path?: string;
}

export interface ProductMutation {
  name?: string;
  description?: string;
  price?: number;
  discount?: number;
  stock?: boolean;
  category?: string;
  image_path?: string;
  image_avif_path?: string;
  is_archived?: boolean;
}

export interface ProductWriteResponse {
  command_id: string;
  status: string;
  resulting_revision: number;
  changed_fields?: string[];
  product?: ProductResponse;
  deduplicated?: boolean;
}

export interface BatchUpdateResponse {
  command_id: string;
  status: string;
  resulting_revision: number;
  applied: number;
  changed_fields?: string[];
}

export interface BulkChangesResponse {
  command_id: string;
  status: string;
  action: string;
  changes: unknown[];
  total_changes: number;
}

export interface BulkApplyResponse {
  command_id: string;
  status: string;
  resulting_revision: number;
  changed?: number;
  skipped?: number;
  changes?: unknown[];
  deduplicated?: boolean;
}

export interface DeleteProductResponse {
  status: string;
  command_id?: string;
  resulting_revision: number;
}

export interface ChangeSetUndoResponse {
  status: string;
  undo_change_set_id: string;
  change_set: unknown;
}

export interface ChangeSetApplyResponse {
  status: string;
  applied: number;
  resulting_revision: number;
  change_set_id: string;
}

export interface HistoryEntry {
  product_name?: string;
  product_id?: string;
  field?: string;
  timestamp?: string;
  by?: string;
  rev?: number;
  before?: unknown;
  after?: unknown;
  change_set_id?: string;
  source_change_set_id?: string;
}

export interface HistoryResponse {
  total_products: number;
  products_with_history: number;
  entries: HistoryEntry[];
  catalog_version?: string;
  catalog_last_updated?: string;
}

export interface RevisionResponse {
  rev: number;
  last_updated: string;
}

export interface CategoryRegistryResponse {
  rev: number;
  nav_groups: unknown[];
  categories: unknown[];
}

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

export interface PublicationPreviewResponse {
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
}

export interface JobRef {
  job_id: string;
  status: string;
}

export interface JobResponse {
  id: string;
  type: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  started_at?: string;
  completed_at?: string;
  scheduled_at?: string;
  result?: unknown;
  error?: string;
}

export interface JobsListResponse {
  jobs: Array<
    Pick<
      JobResponse,
      'id' | 'type' | 'status' | 'progress' | 'started_at' | 'completed_at' | 'scheduled_at'
    >
  >;
  recovered: unknown[];
  missed: unknown[];
}
