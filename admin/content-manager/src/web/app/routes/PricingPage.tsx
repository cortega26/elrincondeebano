import { useState } from 'react';
import { Feedback } from '../components/Feedback.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';
import { AuditPanel } from '../pricing/AuditPanel.tsx';
import { CategoryDashboard } from '../pricing/CategoryDashboard.tsx';
import { MappingPanel } from '../pricing/MappingPanel.tsx';
import { PricingNotifications } from '../pricing/PricingNotifications.tsx';
import { SettingsPanel } from '../pricing/SettingsPanel.tsx';
import {
  coveragePercent,
  formatClp,
  formatPercent,
  offerReminders,
} from '../pricing/pricingView.ts';
import { usePricingWorkspace } from '../pricing/usePricingWorkspace.ts';

type PricingTab = 'auditoria' | 'dashboard' | 'mapeo' | 'ajustes';

const TABS: Array<{ id: PricingTab; label: string }> = [
  { id: 'auditoria', label: 'Auditoría' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'mapeo', label: 'Mapeo' },
  { id: 'ajustes', label: 'Ajustes' },
];

export function PricingPage(): React.ReactElement {
  const ws = usePricingWorkspace();
  const [tab, setTab] = useState<PricingTab>('auditoria');
  const { doc, audit, coverage, offers, loading, busy, loadError, feedback, setFeedback } = ws;

  if (loadError) {
    return (
      <main role="main" aria-label="Precios">
        <div className="cm-page-header">
          <div className="cm-page-header__title">
            <h1>Precios y márgenes</h1>
          </div>
        </div>
        <Feedback kind="error">{`No se pudieron cargar los precios: ${loadError}`}</Feedback>
        <button type="button" onClick={() => void ws.reload()}>
          Reintentar
        </button>
      </main>
    );
  }

  if (loading && (!doc || !audit || !coverage)) {
    return (
      <main role="main" aria-label="Precios">
        <div className="cm-page-header">
          <div className="cm-page-header__title">
            <h1>Precios y márgenes</h1>
          </div>
        </div>
        <TableSkeleton rows={5} label="Cargando precios…" />
      </main>
    );
  }

  if (!doc || !audit || !coverage) {
    return (
      <main role="main" aria-label="Precios">
        <h1>Precios y márgenes</h1>
        <p className="pricing-hint">Sin datos de precios disponibles.</p>
      </main>
    );
  }

  const reminders = offerReminders(offers?.offers ?? [], new Date());
  const marginAlert = audit
    ? audit.summary.by_state.bajo_costo + audit.summary.by_state.bajo_piso
    : 0;
  const alertCount =
    reminders.vencidas_sin_revertir.length +
    reminders.por_vencer.length +
    (marginAlert > 0 ? 1 : 0);

  return (
    <main role="main" aria-label="Precios" className="pricing-page">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Precios y márgenes</h1>
          <span className="cm-page-header__subtitle">
            Datos privados en data/.pricing/ (gitignored): costos, competencia y ofertas nunca se
            publican al storefront.
          </span>
        </div>
        <div className="cm-page-header__actions">
          {alertCount > 0 && (
            <span className="pricing-alert-pill" aria-label={`${alertCount} alertas de precios`}>
              {alertCount} alerta(s)
            </span>
          )}
          <button type="button" disabled={loading || busy} onClick={() => void ws.reload()}>
            Actualizar
          </button>
        </div>
      </div>

      <div aria-live="polite">
        {feedback && (
          <Feedback kind={feedback.kind} onDismiss={() => setFeedback(null)}>
            {feedback.text}
          </Feedback>
        )}
      </div>

      <PricingNotifications
        reminders={reminders}
        summary={audit.summary}
        onReviewAudit={() => setTab('auditoria')}
        onReviewOffers={() => setTab('ajustes')}
      />

      <section className="pricing-summary" aria-label="Resumen de cobertura y márgenes">
        <div className="pricing-stat">
          <span className="pricing-stat__label">Cobertura de costo</span>
          <strong className="pricing-stat__value">
            {coverage.summary.with_cost}/{coverage.active_products}
          </strong>
          <span className="pricing-stat__meta">
            {formatPercent(coveragePercent(coverage.summary.with_cost, coverage.active_products))}{' '}
            de activos
          </span>
        </div>
        <div className="pricing-stat">
          <span className="pricing-stat__label">Margen promedio</span>
          <strong className="pricing-stat__value">
            {formatClp(coverage.summary.average_margin)}
          </strong>
          <span className="pricing-stat__meta">CLP por producto con costo</span>
        </div>
        <div className="pricing-stat">
          <span className="pricing-stat__label">Mapeados</span>
          <strong className="pricing-stat__value">{audit.summary.mapped}</strong>
          <span className="pricing-stat__meta">
            {audit.summary.comparable} comparables · {audit.summary.stale} vencidos
          </span>
        </div>
        <div className="pricing-stat pricing-stat--danger">
          <span className="pricing-stat__label">Bajo costo</span>
          <strong className="pricing-stat__value">{audit.summary.by_state.bajo_costo}</strong>
          <span className="pricing-stat__meta">margen negativo</span>
        </div>
        <div className="pricing-stat pricing-stat--warning">
          <span className="pricing-stat__label">Bajo piso</span>
          <strong className="pricing-stat__value">{audit.summary.by_state.bajo_piso}</strong>
          <span className="pricing-stat__meta">
            riesgo promo: {audit.summary.by_state.riesgo_fin_promo}
          </span>
        </div>
        <div className="pricing-stat">
          <span className="pricing-stat__label">Frescos</span>
          <strong className="pricing-stat__value">{audit.summary.fresh}</strong>
          <span className="pricing-stat__meta">datos dentro de vigencia</span>
        </div>
      </section>

      <div className="pricing-tabs" role="tablist" aria-label="Secciones de precios">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === 'auditoria' && <AuditPanel audit={audit} />}
      {tab === 'dashboard' && <CategoryDashboard coverage={coverage} />}
      {tab === 'mapeo' && (
        <MappingPanel
          doc={doc}
          audit={audit}
          busy={busy}
          onSave={ws.saveMapping}
          onUnmap={ws.unmap}
          onImport={ws.importCsv}
          onExport={ws.exportCsv}
        />
      )}
      {tab === 'ajustes' && (
        <SettingsPanel
          doc={doc}
          audit={audit}
          offers={offers}
          busy={busy}
          onSaveSettings={ws.saveSettings}
          onRevertOffer={ws.revertOffer}
          onReconcileOffers={ws.reconcileOffers}
        />
      )}
    </main>
  );
}
