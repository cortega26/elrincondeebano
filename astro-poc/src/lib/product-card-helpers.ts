import {
  getProductCardImageSource,
  type ResponsiveImageSource,
  type ProductRecord,
} from './catalog';
import { effectivePrice } from './formatting';

export interface ProductCardData {
  price: number;
  discount: number;
  finalPrice: number;
  hasDiscount: boolean;
  discountPercent: number;
  searchText: string;
  imageSource: ResponsiveImageSource;
  avifImageSource: ResponsiveImageSource | null;
  dataAttributes: Record<string, string>;
}

// Plan 195: canonical INTEGER discount formula for shopper-facing badges.
// The admin list shows two decimals (admin shared/discount.ts) and catalog
// filters compare the raw ratio — different surfaces, deliberately not
// unified; this name is the contract that must stay integer here.
export function discountPercentInt(price: number, discount: number): number {
  return discount > 0 && price > 0 ? Math.round((discount / price) * 100) : 0;
}

export function computeProductCardData(
  product: ProductRecord,
  index: number,
  sku?: string
): ProductCardData {
  const price = typeof product.price === 'number' ? product.price : 0;
  const discount = typeof product.discount === 'number' ? product.discount : 0;
  const finalPrice = effectivePrice(price, discount);
  const hasDiscount = discount > 0 && price > 0 && finalPrice < price;
  const discountPercent = hasDiscount ? discountPercentInt(price, discount) : 0;

  const searchText = [product.name, product.description, product.category]
    .filter(Boolean)
    .join(' ');

  const imageSource = getProductCardImageSource(product.image_path);
  const avifPath = product.image_avif_path;
  const avifImageSource = avifPath ? getProductCardImageSource(avifPath) : null;

  // Plan 239: single source of the DOM contract the runtime reads through
  // `dataset.product*` (catalog-view.js, storefront.js, card-registry.js).
  // The three card components spread this object instead of hand-writing the
  // attributes; `sku` is an explicit argument because it is unique per
  // rendered card (duplicates in catalog.ts get a `-2` suffix) and cannot be
  // re-derived from `product` alone. Pinned by
  // test/storefront.product-card-attributes.spec.js.
  const dataAttributes: Record<string, string> = {
    ...(sku ? { 'data-product-id': String(sku) } : {}),
    'data-product-name': String(product.name || ''),
    'data-product-category': String(product.category || ''),
    'data-product-description': String(product.description || ''),
    'data-product-search-text': searchText,
    'data-product-price': String(price),
    'data-product-discount': String(discount),
    'data-product-final-price': String(finalPrice),
    'data-product-order': String(index),
    'data-product-stock': String(product.stock ?? true),
  };

  return {
    price,
    discount,
    finalPrice,
    hasDiscount,
    discountPercent,
    searchText,
    imageSource,
    avifImageSource,
    dataAttributes,
  };
}
