import type { PricingAuditResponse } from '../../api/pricing.ts';
import type { OfferReminders } from './pricingView.ts';

// Plan 296 Fase 4a: notificaciones derivadas en UI (sin estado persistido, sin
// canales externos). El bloqueo de ofertas usa el mismo predicado que publish.
export interface PricingNotificationsProps {
  reminders: OfferReminders;
  summary: PricingAuditResponse['summary'];
  onReviewAudit: () => void;
  onReviewOffers: () => void;
}

function offerIds(offers: Array<{ offer_id: string }>): string {
  return offers.map((offer) => offer.offer_id).join(', ');
}

export function PricingNotifications({
  reminders,
  summary,
  onReviewAudit,
  onReviewOffers,
}: PricingNotificationsProps): React.ReactElement | null {
  const expired = reminders.vencidas_sin_revertir;
  const expiring = reminders.por_vencer;
  const lowCost = summary.by_state.bajo_costo;
  const lowFloor = summary.by_state.bajo_piso;
  const hasMarginAlerts = lowCost + lowFloor > 0;
  if (expired.length === 0 && expiring.length === 0 && !hasMarginAlerts) return null;

  return (
    <section className="pricing-notifications" aria-label="Notificaciones de precios">
      {expired.length > 0 && (
        <div className="pricing-notification pricing-notification--danger" role="alert">
          <span>
            <strong>Publicación bloqueada:</strong> {expired.length} oferta(s) vencida(s) sin
            revertir ({offerIds(expired)}). Reviértelas en Ajustes para habilitar publish.
          </span>
          <button type="button" className="btn--sm" onClick={onReviewOffers}>
            Revisar ofertas
          </button>
        </div>
      )}
      {expiring.length > 0 && (
        <div className="pricing-notification pricing-notification--warning" role="status">
          <span>
            <strong>Recordatorio:</strong> {expiring.length} oferta(s) vencen en las próximas 72 h (
            {offerIds(expiring)}).
          </span>
          <button type="button" className="btn--sm" onClick={onReviewOffers}>
            Revisar ofertas
          </button>
        </div>
      )}
      {hasMarginAlerts && (
        <div className="pricing-notification" role="status">
          <span>
            <strong>Atención de margen:</strong> {lowCost} bajo costo y {lowFloor} bajo piso.
          </span>
          <button type="button" className="btn--sm" onClick={onReviewAudit}>
            Ver auditoría
          </button>
        </div>
      )}
    </section>
  );
}
