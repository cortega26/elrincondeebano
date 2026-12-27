import type { BadgeTone } from '../ui/Badge.tsx';
import type { PricingState } from '../../api/pricing.ts';

export const PRICING_STATE_LABELS: Record<PricingState, string> = {
  bajo_costo: 'Bajo costo',
  bajo_piso: 'Bajo piso',
  riesgo_fin_promo: 'Riesgo fin de promo',
  dato_vencido: 'Dato vencido',
  sin_mapeo: 'Sin mapeo',
  no_comparable: 'No comparable',
  ok: 'OK',
};

export const PRICING_STATE_TONES: Record<PricingState, BadgeTone> = {
  bajo_costo: 'danger',
  bajo_piso: 'warning',
  riesgo_fin_promo: 'warning',
  dato_vencido: 'info',
  sin_mapeo: 'neutral',
  no_comparable: 'neutral',
  ok: 'success',
};

const WARNING_LABELS: Record<string, string> = {
  vigencia_desconocida: 'Vigencia desconocida',
  precio_bajo_piso_regular: 'Precio bajo piso regular',
  sin_oferta_sostenible: 'Sin oferta sostenible',
  margen_negativo: 'Margen negativo',
};

export function formatClp(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `$${Math.round(value).toLocaleString('es-CL')}`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${Math.round(value)}%`;
}

export function warningLabel(warning: string): string {
  return WARNING_LABELS[warning] ?? warning;
}

export function coveragePercent(withCost: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((withCost / total) * 100);
}
