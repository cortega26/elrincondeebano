// Plan 296 Fase 2: CSV de mapeo y costos manuales del dominio privado.
// Solo viaja por la API local del admin; nunca al storefront.
import {
  PRICING_MUTABLE_FIELDS,
  pricingProductSchema,
  type PricingDocument,
  type PricingProduct,
} from './schemas/pricing.ts';

export const PRICING_CSV_COLUMNS = ['product_id', ...PRICING_MUTABLE_FIELDS] as const;

// Plan 319: mismo guard de fórmulas que el export de catálogo (plan 184) —
// celdas que empiezan con introductor de fórmula se neutralizan con apóstrofo
// para que una planilla no las evalúe al abrir el CSV privado.
const FORMULA_INTRODUCERS = new Set(['=', '+', '-', '@', '\t', '\r']);

export function guardSpreadsheetFormula(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return text.length > 0 && FORMULA_INTRODUCERS.has(text[0]) ? `'${text}` : text;
}

export function csvEscape(value: unknown): string {
  const text = guardSpreadsheetFormula(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function exportPricingCsv(doc: PricingDocument): string {
  const lines = [PRICING_CSV_COLUMNS.join(',')];
  for (const item of doc.products) {
    const row = PRICING_CSV_COLUMNS.map((column) => {
      const value = item[column as keyof PricingProduct];
      return csvEscape(value);
    });
    lines.push(row.join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** Parser CSV RFC4180 mínimo (comillas dobles, comas y saltos internos). */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

function parseBoolean(raw: string, fallback: boolean): boolean | string {
  if (raw === '') return fallback;
  if (raw.toLowerCase() === 'true' || raw === '1') return true;
  if (raw.toLowerCase() === 'false' || raw === '0') return false;
  return raw;
}

function parseNullableInt(raw: string, field: string): number | null | string {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  if (!Number.isInteger(value)) return `${field}: entero inválido "${raw}"`;
  return value;
}

function parseRequiredInt(raw: string, fallback: number, field: string): number | string {
  if (raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value)) return `${field}: entero inválido "${raw}"`;
  return value;
}

function nullableText(raw: string): string | null {
  return raw.trim() === '' ? null : raw;
}

const ENUMS: Record<string, readonly string[]> = {
  cost_source: ['manual', 'lider'],
  competitor_source: ['none', 'manual', 'lider'],
  promo_type: ['none', 'price_drop', 'percent', 'multi_buy'],
};

export type PricingCsvParseResult =
  { ok: true; items: PricingProduct[] } | { ok: false; errors: string[] };

export function parsePricingCsv(csv: string): PricingCsvParseResult {
  const rows = parseCsvRows(csv);
  if (rows.length === 0) return { ok: false, errors: ['CSV vacío'] };
  const headers = rows[0].map((header) => header.trim());
  const idIndex = headers.indexOf('product_id');
  if (idIndex < 0) return { ok: false, errors: ['Falta la columna product_id'] };
  const indexByColumn = new Map(headers.map((header, index) => [header, index]));
  const cell = (row: string[], column: string): string => {
    const index = indexByColumn.get(column);
    return index === undefined ? '' : (row[index] ?? '');
  };
  const items: PricingProduct[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    if (row.every((value) => value.trim() === '')) continue;
    const line = r + 1;
    const productId = (row[idIndex] ?? '').trim();
    if (!productId) {
      errors.push(`Línea ${line}: product_id vacío`);
      continue;
    }
    if (seen.has(productId)) {
      errors.push(`Línea ${line}: product_id duplicado "${productId}"`);
      continue;
    }
    seen.add(productId);
    const rawEnum = (column: string, fallback: string): string | null => {
      const raw = cell(row, column).trim();
      if (raw === '') return fallback;
      if (!(ENUMS[column] ?? []).includes(raw)) {
        errors.push(`Línea ${line}: ${column} inválido "${raw}"`);
        return null;
      }
      return raw;
    };
    const costSource = rawEnum('cost_source', 'manual');
    const competitorSource = rawEnum('competitor_source', 'none');
    const promoType = rawEnum('promo_type', 'none');
    const manualCost = parseNullableInt(cell(row, 'manual_cost'), 'manual_cost');
    const landedCost = parseNullableInt(cell(row, 'landed_cost'), 'landed_cost');
    const regularPrice = parseNullableInt(
      cell(row, 'competitor_regular_price'),
      'competitor_regular_price'
    );
    const promoPrice = parseNullableInt(
      cell(row, 'competitor_promo_price'),
      'competitor_promo_price'
    );
    const promoLimit = parseNullableInt(cell(row, 'promo_limit_qty'), 'promo_limit_qty');
    const packQuantity = parseRequiredInt(cell(row, 'pack_quantity'), 1, 'pack_quantity');
    const taxIncluded = parseBoolean(cell(row, 'tax_included'), true);
    const parsed = pricingProductSchema.safeParse({
      product_id: productId,
      cost_source: costSource ?? 'manual',
      manual_cost: manualCost,
      landed_cost: landedCost,
      tax_included: taxIncluded,
      pack_quantity: packQuantity,
      unit: cell(row, 'unit').trim() || 'unidad',
      competitor_source: competitorSource ?? 'none',
      competitor_name: nullableText(cell(row, 'competitor_name')),
      competitor_ean: nullableText(cell(row, 'competitor_ean')),
      competitor_sku: nullableText(cell(row, 'competitor_sku')),
      competitor_url: nullableText(cell(row, 'competitor_url')),
      competitor_regular_price: regularPrice,
      competitor_promo_price: promoPrice,
      promo_type: promoType ?? 'none',
      promo_limit_qty: promoLimit,
      promo_ends_at: nullableText(cell(row, 'promo_ends_at')),
      competitor_updated_at: nullableText(cell(row, 'competitor_updated_at')),
      notes: nullableText(cell(row, 'notes')),
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`Línea ${line}: ${issue.path.join('.') || 'fila'} — ${issue.message}`);
      }
      continue;
    }
    items.push(parsed.data);
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, items };
}
