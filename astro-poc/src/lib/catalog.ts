import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { absoluteUrl } from './seo';
import { effectivePrice } from './formatting';

import rawProducts from '../data/products.json';
import rawCategories from '../data/categories.json';
import rawStorefrontExperience from '../data/storefront-experience.json';
import rawStorefrontBundles from '../data/storefront-bundles.json';
import { getProductSku as getSharedProductSku, normalizeIdentity } from './product-identity';
import type {
  ProductRecord,
  ProductCatalog,
  CategoryRecord,
  NavGroupRecord,
  CategoryRegistry,
  StorefrontTrustItem,
  StorefrontBundleRecord,
} from './data-schemas';
import type { StorefrontExperience as StorefrontExperienceData } from './data-schemas';

export type ProductImageVariant = {
  src?: string;
  url?: string;
  width?: number;
};

export type ProductWithSku = {
  sku: string;
  product: ProductRecord;
};

export type NavGroup = {
  id: string;
  label: string;
  categories: Array<{
    key: string;
    slug: string;
    label: string;
    legacyPath: string;
    modernPath: string;
  }>;
};

export type ProductReference = {
  category: string;
  name: string;
};

export type StorefrontCompanionRule = {
  sourceCategories: string[];
  targets: ProductReference[];
};

export type StorefrontExperience = StorefrontExperienceData & {
  bundles: StorefrontBundleRecord[];
  companionRules: StorefrontCompanionRule[];
};

export type StorefrontBundle = StorefrontBundleRecord & {
  itemsResolved: ProductWithSku[];
  totalPrice: number;
  savingsPercent: number;
};

export type ResponsiveImageSource = {
  src: string;
  srcset?: string;
  sizes?: string;
};

export type {
  ProductRecord,
  ProductCatalog,
  CategoryRecord,
  NavGroupRecord,
  CategoryRegistry,
  StorefrontTrustItem,
  StorefrontBundleRecord,
};

const PLACEHOLDER_IMAGE_URL = '/assets/images/web/placeholder.svg';
const DEFAULT_PRODUCT_CARD_WIDTHS = Object.freeze([200, 320, 400, 480, 640]);
const DEFAULT_PRODUCT_DETAIL_WIDTHS = Object.freeze([320, 400, 640]);
const PRODUCT_ASSET_PREFIX = 'assets/images/';
const PRODUCT_VARIANT_PREFIX = 'assets/images/variants';
const VARIANT_EXISTS_CACHE = new Map<string, boolean>();
// import.meta.url is unreliable during Astro prerender (resolves to dist/.prerender/chunks/).
// Instead, detect the astro-poc root by looking for astro.config.mjs from process.cwd(),
// which is astro-poc/ during builds and the repo root during tests/scripts.
function resolveAstroRoot(): string {
  const cwd = process.cwd();
  if (existsSync(path.join(cwd, 'astro.config.mjs'))) {
    return cwd;
  }
  const subdir = path.join(cwd, 'astro-poc');
  if (existsSync(path.join(subdir, 'astro.config.mjs'))) {
    return subdir;
  }
  return cwd;
}
const ASTRO_ROOT = resolveAstroRoot();
const REPO_ROOT = path.resolve(ASTRO_ROOT, '..');
const STATIC_ASSET_ROOTS = [path.join(ASTRO_ROOT, 'public'), REPO_ROOT];

export const PRODUCT_CARD_IMAGE_SIZES =
  '(max-width: 575px) calc(50vw - 1.25rem), (max-width: 991px) calc(33vw - 1.5rem), (max-width: 1399px) calc(25vw - 1.75rem), 280px';
export const PRODUCT_DETAIL_IMAGE_SIZES =
  '(max-width: 767px) calc(100vw - 2rem), (max-width: 991px) 44vw, 38vw';

const catalog = rawProducts as ProductCatalog;
const categoryRegistry = rawCategories as CategoryRegistry;
const storefrontExperience = {
  ...(rawStorefrontExperience as Omit<StorefrontExperience, 'bundles'>),
  bundles: rawStorefrontBundles as StorefrontBundleRecord[],
} as StorefrontExperience;
let cachedProductsWithSku: ProductWithSku[] | null = null;
let cachedCartPriceIndex: Record<string, [number, number, 0 | 1]> | null = null;
let cachedCategoryIndexes: {
  byKey: Map<string, CategoryRecord>;
  bySlug: Map<string, CategoryRecord>;
} | null = null;
let cachedReferenceMap: Map<string, ProductWithSku> | null = null;
let cachedNavigationGroups: NavGroup[] | null = null;

function normalizeCategoryToken(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().toLowerCase();
}

function getCategoryIndexes() {
  if (cachedCategoryIndexes) {
    return cachedCategoryIndexes;
  }

  const byKey = new Map<string, CategoryRecord>();
  const bySlug = new Map<string, CategoryRecord>();
  for (const category of categoryRegistry.categories || []) {
    if (!category || typeof category !== 'object') {
      continue;
    }
    if (category.key) {
      byKey.set(normalizeCategoryToken(category.key), category);
    }
    if (category.slug) {
      bySlug.set(normalizeCategoryToken(category.slug), category);
    }
  }

  cachedCategoryIndexes = { byKey, bySlug };
  return cachedCategoryIndexes;
}

export function getProductSku(product: ProductRecord): string {
  return getSharedProductSku(product);
}

function encodePathSegment(segment: string): string {
  if (!segment) {
    return segment;
  }

  try {
    return encodeURIComponent(decodeURIComponent(segment));
  } catch {
    return encodeURIComponent(segment);
  }
}

function encodePathname(pathname: string): string {
  return pathname.split('/').map(encodePathSegment).join('/');
}

function normalizeAssetPath(assetPath: unknown): string {
  if (typeof assetPath !== 'string') {
    return '';
  }

  return assetPath.trim().replace(/^\/+/, '');
}

export function resolveImageUrl(imagePath: unknown): string {
  const trimmed = normalizeAssetPath(imagePath);
  if (!trimmed) {
    return PLACEHOLDER_IMAGE_URL;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      url.pathname = encodePathname(url.pathname);
      return url.toString();
    } catch {
      return trimmed;
    }
  }

  try {
    return encodePathname(`/${trimmed.replace(/^\/+/, '')}`);
  } catch {
    const normalized = trimmed.replace(/^\/+/, '');
    return `/${encodePathname(normalized).replace(/^\/+/, '')}`;
  }
}

function buildVariantAssetPath(imagePath: unknown, width: number): string {
  const normalized = normalizeAssetPath(imagePath);
  if (!normalized || !normalized.startsWith(PRODUCT_ASSET_PREFIX)) {
    return '';
  }

  const relativePath = normalized.slice(PRODUCT_ASSET_PREFIX.length);
  return `${PRODUCT_VARIANT_PREFIX}/w${width}/images/${relativePath}`;
}

function publicAssetExists(assetPath: string): boolean {
  const normalized = normalizeAssetPath(assetPath);
  if (!normalized) {
    return false;
  }

  if (VARIANT_EXISTS_CACHE.has(normalized)) {
    return VARIANT_EXISTS_CACHE.get(normalized) || false;
  }

  // Plan 185: serve first-touches from one precomputed walk instead of
  // thousands of sync stats. The direct probe stays as a fallback so files
  // created mid-build still resolve; either answer is memoized below.
  const walked = buildVariantExistenceSet();
  const exists =
    walked.has(normalized) ||
    STATIC_ASSET_ROOTS.some((rootPath) => existsSync(path.join(rootPath, normalized)));
  VARIANT_EXISTS_CACHE.set(normalized, exists);
  return exists;
}

// Plan 185: one directory walk per build process instead of a per-card stat
// storm. Walk targets are scoped to the trees that existence probes can ever
// hit (public/ + the repo assets/ subtree) — never the whole repo (which
// would drag in node_modules/.git). Lazily built; correctness never depends
// on it because publicAssetExists falls back to a direct probe.
let variantWalkCache: Set<string> | null = null;

function buildVariantExistenceSet(): Set<string> {
  if (variantWalkCache) {
    return variantWalkCache;
  }
  const existing = new Set<string>();
  const targets: Array<{ dir: string; prefix: string }> = [
    { dir: path.join(ASTRO_ROOT, 'public'), prefix: '' },
    { dir: path.join(REPO_ROOT, 'assets'), prefix: 'assets' },
  ];
  for (const { dir, prefix } of targets) {
    walkFilesIntoSet(dir, dir, prefix, existing);
  }
  variantWalkCache = existing;
  return existing;
}

function walkFilesIntoSet(
  rootDir: string,
  currentDir: string,
  prefix: string,
  out: Set<string>
): void {
  let entries;
  try {
    entries = readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkFilesIntoSet(rootDir, full, prefix, out);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      out.add(prefix ? `${prefix}/${rel}` : rel);
    }
  }
}

function getResponsiveVariantSet(
  imagePath: unknown,
  widths: readonly number[]
): ProductImageVariant[] {
  const normalized = normalizeAssetPath(imagePath);
  if (!normalized) {
    return [];
  }

  return widths
    .map((width) => {
      const variantPath = buildVariantAssetPath(normalized, width);
      if (!variantPath || !publicAssetExists(variantPath)) {
        return null;
      }
      return { src: resolveImageUrl(variantPath), width };
    })
    .filter(Boolean) as ProductImageVariant[];
}

function buildSrcset(variants: ProductImageVariant[]): string | undefined {
  const srcset = variants
    .map((variant) => {
      const src = typeof variant.src === 'string' ? variant.src : variant.url;
      const width = variant.width;
      if (!src || typeof width !== 'number') {
        return '';
      }
      return `${src} ${width}w`;
    })
    .filter(Boolean)
    .join(', ');

  return srcset || undefined;
}

export function getResponsiveImageSource(
  imagePath: unknown,
  {
    widths = DEFAULT_PRODUCT_CARD_WIDTHS,
    sizes = PRODUCT_CARD_IMAGE_SIZES,
  }: {
    widths?: readonly number[];
    sizes?: string;
  } = {}
): ResponsiveImageSource {
  const variants = getResponsiveVariantSet(imagePath, widths);
  const srcset = buildSrcset(variants);
  const src = variants[0]?.src || resolveImageUrl(imagePath);

  return {
    src,
    srcset,
    sizes: srcset ? sizes : undefined,
  };
}

export function getProductCardImageSource(imagePath: unknown): ResponsiveImageSource {
  return getResponsiveImageSource(imagePath, {
    widths: DEFAULT_PRODUCT_CARD_WIDTHS,
    sizes: PRODUCT_CARD_IMAGE_SIZES,
  });
}

export function getProductDetailImageSource(imagePath: unknown): ResponsiveImageSource {
  return getResponsiveImageSource(imagePath, {
    widths: DEFAULT_PRODUCT_DETAIL_WIDTHS,
    sizes: PRODUCT_DETAIL_IMAGE_SIZES,
  });
}

export function getProducts(): ProductRecord[] {
  return [...(catalog.products || [])].filter(
    (product) => product && product.is_archived !== true && product.stock !== false
  );
}

export function getProductsWithSku(): ProductWithSku[] {
  if (cachedProductsWithSku) {
    return cachedProductsWithSku;
  }

  const seenSkuCounts = new Map<string, number>();
  cachedProductsWithSku = getProducts().map((product) => {
    const baseSku = getProductSku(product);
    const seen = seenSkuCounts.get(baseSku) || 0;
    const nextCount = seen + 1;
    seenSkuCounts.set(baseSku, nextCount);
    const sku = nextCount === 1 ? baseSku : `${baseSku}-${nextCount}`;
    return { sku, product };
  });
  cachedProductsByCategory = null;

  return cachedProductsWithSku;
}

/** Plan 282: compact id → [price, discount, inStock(1|0)] for EVERY non-archived
 *  product (out-of-stock included, so checkout can flag them). Keys match the
 *  card `data-product-id` (getProductsWithSku) for rendered products. */
export function getCartPriceIndex(): Record<string, [number, number, 0 | 1]> {
  if (cachedCartPriceIndex) {
    return cachedCartPriceIndex;
  }

  const index: Record<string, [number, number, 0 | 1]> = {};
  for (const { sku, product } of getProductsWithSku()) {
    const price = typeof product.price === 'number' ? product.price : 0;
    const discount = typeof product.discount === 'number' ? product.discount : 0;
    index[sku] = [price, discount, 1];
  }
  // Out-of-stock products are never rendered as cards, so they are absent from
  // getProductsWithSku(). Add them with flag 0; a shareable key with a live
  // product wins over the dormant record.
  for (const product of catalog.products || []) {
    if (!product || product.is_archived === true || product.stock !== false) {
      continue;
    }
    const sku = getProductSku(product);
    if (!sku || Object.prototype.hasOwnProperty.call(index, sku)) {
      continue;
    }
    const price = typeof product.price === 'number' ? product.price : 0;
    const discount = typeof product.discount === 'number' ? product.discount : 0;
    index[sku] = [price, discount, 0];
  }

  cachedCartPriceIndex = index;
  return cachedCartPriceIndex;
}

/** Plan 286: the Product JSON-LD must match what the page shows. */
export function toStructuredDataProduct({ sku, product }: ProductWithSku) {
  const price = typeof product.price === 'number' ? product.price : 0;
  const discount = typeof product.discount === 'number' ? product.discount : 0;
  return {
    sku,
    name: product.name,
    description: product.description,
    image: absoluteUrl(resolveImageUrl(product.image_path)),
    price: effectivePrice(price, discount),
    stock: Boolean(product.stock),
    brand: typeof product.brand === 'string' ? product.brand : undefined,
    category: product.category,
  };
}

const SEARCH_EXCLUDED_NAV_GROUPS = new Set(['alcohol']);

export function isSearchExcludedCategory(categoryKey: string): boolean {
  const navGroup = getCategoryByKey(categoryKey)?.nav_group;
  return SEARCH_EXCLUDED_NAV_GROUPS.has(
    String(navGroup || '')
      .trim()
      .toLowerCase()
  );
}

export function getSearchableProductsWithSku(): ProductWithSku[] {
  return getProductsWithSku().filter(({ product }) => !isSearchExcludedCategory(product.category));
}

function productReferenceKey(reference: ProductReference): string {
  return `${normalizeCategoryToken(reference.category)}::${normalizeSearchToken(reference.name)}`;
}

function normalizeSearchToken(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function getProductReferenceMap(): Map<string, ProductWithSku> {
  if (cachedReferenceMap) {
    return cachedReferenceMap;
  }
  cachedReferenceMap = new Map(
    getProductsWithSku().map((item) => [
      productReferenceKey({ category: item.product.category, name: item.product.name }),
      item,
    ])
  );
  return cachedReferenceMap;
}

export function getStorefrontExperience(): StorefrontExperience {
  return storefrontExperience;
}

export function getStorefrontTrustItems(): StorefrontTrustItem[] {
  return storefrontExperience.trustBar.highlights || [];
}

export function getStorefrontStatusItems(): StorefrontTrustItem[] {
  return storefrontExperience.trustBar.statusItems || [];
}

export function getProductByReference(reference: ProductReference): ProductWithSku | undefined {
  return getProductReferenceMap().get(productReferenceKey(reference));
}

export function getProductsByReferences(references: ProductReference[]): ProductWithSku[] {
  const seen = new Set<string>();
  const resolved: ProductWithSku[] = [];
  references.forEach((reference) => {
    const product = getProductByReference(reference);
    if (!product || seen.has(product.sku)) {
      return;
    }
    seen.add(product.sku);
    resolved.push(product);
  });
  return resolved;
}

function resolveHomeCategories(categoryKeys: string[]): NavGroup['categories'] {
  const categories = getNavigationGroups().flatMap((group) => group.categories || []);
  const byKey = new Map(
    categories.map((category) => [normalizeCategoryToken(category.key), category])
  );

  return categoryKeys
    .map((categoryKey) => byKey.get(normalizeCategoryToken(categoryKey)))
    .filter(Boolean) as NavGroup['categories'];
}

export function getHomePrimaryCategories(): NavGroup['categories'] {
  return resolveHomeCategories(storefrontExperience.home.primaryCategories);
}

export function getHomeSecondaryCategories(): NavGroup['categories'] {
  return resolveHomeCategories(storefrontExperience.home.secondaryCategories);
}

export function getHomeFeaturedDeals(): ProductWithSku[] {
  return [...getProductsWithSku()]
    .filter(
      ({ product }) => Number(product.discount) > 0 && !isSearchExcludedCategory(product.category)
    )
    .sort((a, b) => {
      const priceA = Number(a.product.price) || 0;
      const priceB = Number(b.product.price) || 0;
      const discountA = Number(a.product.discount) || 0;
      const discountB = Number(b.product.discount) || 0;
      const percentA = priceA > 0 ? discountA / priceA : 0;
      const percentB = priceB > 0 ? discountB / priceB : 0;
      if (percentB !== percentA) {
        return percentB - percentA;
      }
      return priceA - priceB;
    })
    .slice(0, 4);
}

export function getHomeQuickPicks(): ProductWithSku[] {
  return getProductsByReferences(storefrontExperience.home.fallbackQuickPicks);
}

export function getHomeFeaturedStaples(): ProductWithSku[] {
  return getProductsByReferences(storefrontExperience.home.featuredStaples);
}

export interface AlMayorCustomItem {
  name: string;
  description?: string;
}

/**
 * Plan 313: Al Mayor — colección contra pedido con días de despacho
 * programados, en la experience para cambiarla sin tocar código.
 * A diferencia del menoreo, los ítems resuelven contra TODOS los
 * productos no archivados (incluidos `stock:false`): un encargo a
 * 24+ horas no depende del stock urgente del día. Los duplicados por
 * nombre+categoría se resuelven igual que en el resto del catálogo
 * (gana el último registro). `customItems` son ofertas sin ficha en
 * catálogo (p. ej. Felix), con precio a confirmar por WhatsApp.
 */
export function getHomeAlMayor(): {
  dispatchDays: string[];
  items: ProductWithSku[];
  customItems: AlMayorCustomItem[];
} {
  const alMayor = storefrontExperience.home.alMayor;
  const byReference = new Map<string, ProductRecord>();
  for (const product of catalog.products || []) {
    if (!product || product.is_archived === true) continue;
    byReference.set(productReferenceKey(product), product);
  }
  const seen = new Set<string>();
  const items: ProductWithSku[] = [];
  for (const reference of alMayor?.items ?? []) {
    const product = byReference.get(productReferenceKey(reference));
    if (!product) continue;
    const sku = getProductSku(product);
    if (seen.has(sku)) continue;
    seen.add(sku);
    items.push({ sku, product });
  }
  return {
    dispatchDays: alMayor?.dispatchDays ?? [],
    items,
    customItems: alMayor?.customItems ?? [],
  };
}

export function getStorefrontBundles(): StorefrontBundle[] {
  return (storefrontExperience.bundles || []).map((bundle) => {
    const itemsResolved = getProductsByReferences(bundle.items);
    const totalPrice = itemsResolved.reduce(
      (sum, item) =>
        sum +
        Math.max(
          (typeof item.product.price === 'number' ? item.product.price : 0) -
            (typeof item.product.discount === 'number' ? item.product.discount : 0),
          0
        ),
      0
    );
    const bundlePrice =
      typeof bundle.bundlePrice === 'number' && bundle.bundlePrice > 0
        ? bundle.bundlePrice
        : undefined;
    const savingsPercent =
      bundlePrice !== undefined && totalPrice > 0
        ? Math.round(((totalPrice - bundlePrice) / totalPrice) * 100)
        : 0;
    return {
      ...bundle,
      itemsResolved,
      totalPrice,
      savingsPercent,
    };
  });
}

/** Plan 314: categorías del grupo alcohol (hub /alcoholes/ y subnavegación).
 *  Data-driven desde los nav groups: una categoría nueva entra sola. */
export function getAlcoholCategories(): NavGroup['categories'] {
  return getNavigationGroups().find((group) => group.id === 'alcohol')?.categories || [];
}

export function getCategoryNavGroupId(categoryKey: string): string | undefined {
  const normalized = normalizeCategoryToken(categoryKey);
  if (!normalized) return undefined;
  for (const group of getNavigationGroups()) {
    if (group.categories.some((category) => normalizeCategoryToken(category.key) === normalized)) {
      return group.id;
    }
  }
  return undefined;
}

export function getStorefrontCompanionRules(): StorefrontCompanionRule[] {
  return storefrontExperience.companionRules || [];
}

let cachedProductsByCategory: Map<string, ProductWithSku[]> | null = null;

export function getCategoryKeys(): string[] {
  return getActiveCategories().map((category) => category.key);
}

export function getProductsByCategory(categoryKey: string): ProductWithSku[] {
  if (!cachedProductsByCategory) {
    cachedProductsByCategory = new Map();
    for (const item of getProductsWithSku()) {
      const cat = item.product.category;
      if (!cachedProductsByCategory.has(cat)) {
        cachedProductsByCategory.set(cat, []);
      }
      cachedProductsByCategory.get(cat)!.push(item);
    }
  }
  return cachedProductsByCategory.get(categoryKey) || [];
}

export function getProductBySku(sku: string): ProductWithSku | undefined {
  return getProductsWithSku().find((item) => item.sku === sku);
}

export function getCategoryByKey(categoryKey: string): CategoryRecord | undefined {
  const normalized = normalizeCategoryToken(categoryKey);
  if (!normalized) {
    return undefined;
  }
  return getCategoryIndexes().byKey.get(normalized);
}

export function getCategoryBySlug(categorySlug: string): CategoryRecord | undefined {
  const normalized = normalizeCategoryToken(categorySlug);
  if (!normalized) {
    return undefined;
  }
  return getCategoryIndexes().bySlug.get(normalized);
}

export function resolveCategoryParamToKey(categoryParam: string): string | null {
  const bySlug = getCategoryBySlug(categoryParam);
  if (bySlug) {
    return bySlug.key;
  }
  const byKey = getCategoryByKey(categoryParam);
  return byKey?.key || null;
}

export function getCategoryLabel(categoryKey: string): string {
  const category = getCategoryByKey(categoryKey);
  return category?.display_name?.default || categoryKey;
}

export function getCategoryDescription(categoryKey: string): string {
  const category = getCategoryByKey(categoryKey);
  const explicit = category?.description?.trim();
  if (explicit) {
    return explicit;
  }
  const label = getCategoryLabel(categoryKey);
  return `Explora nuestra selección de ${label} en El Rincón de Ébano.`;
}

export function getCategorySlug(categoryKey: string): string {
  const category = getCategoryByKey(categoryKey);
  if (category?.slug?.trim()) {
    return category.slug;
  }
  return categoryKey;
}

export function getLegacyCategoryPath(categoryKey: string): string {
  const slug = getCategorySlug(categoryKey);
  return `/pages/${slug}.html`;
}

export function getModernCategoryPath(categoryKey: string): string {
  const slug = getCategorySlug(categoryKey);
  return `/${slug}/`;
}

export function getActiveCategories(): CategoryRecord[] {
  return [...(categoryRegistry.categories || [])]
    .filter((category) => category.active !== false)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
}

export function getCategoryRouteParams(): Array<{ param: string; categoryKey: string }> {
  const seen = new Set<string>();
  const routes: Array<{ param: string; categoryKey: string }> = [];

  for (const category of getActiveCategories()) {
    const slug = normalizeIdentity(category.slug);
    if (slug) {
      const slugRoute = slug.toLowerCase();
      if (!seen.has(slugRoute)) {
        routes.push({ param: slugRoute, categoryKey: category.key });
        seen.add(slugRoute);
      }
    }
  }

  return routes;
}

export function getNavigationGroups(): NavGroup[] {
  if (cachedNavigationGroups) {
    return cachedNavigationGroups;
  }

  const activeCategories = getActiveCategories();

  const groups = (categoryRegistry.nav_groups || [])
    .filter((group) => group.active !== false)
    .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    .map((group) => {
      const categories = activeCategories
        .filter((category) => category.nav_group === group.id)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
        .map((category) => ({
          key: category.key,
          slug: getCategorySlug(category.key),
          label: category.display_name?.default || category.key,
          legacyPath: getLegacyCategoryPath(category.key),
          modernPath: getModernCategoryPath(category.key),
        }));

      return {
        id: group.id,
        label: group.display_name?.default || group.id,
        categories,
      };
    })
    .filter((group) => group.categories.length > 0);

  cachedNavigationGroups = groups;
  return cachedNavigationGroups;
}

export const catalogMeta = {
  version: catalog.version || null,
  lastUpdated: catalog.last_updated || null,
};
