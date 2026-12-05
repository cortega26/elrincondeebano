import { useState, useEffect } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import { DIAGNOSTIC_STATUS_LABEL } from '../components/statusLabels.ts';
import { Badge, type BadgeTone } from '../ui/Badge.tsx';
import { Icon } from '../ui/Icon.tsx';
import { TableSkeleton } from '../ui/Skeleton.tsx';

const client = new ContentManagerClient();

interface DiagnosticCheck {
  name: string;
  status: 'ok' | 'warn' | 'error';
  message: string;
  remediation?: string;
}

interface DoctorReport {
  timestamp: string;
  nodeVersion: string;
  repoRoot: string;
  checks: DiagnosticCheck[];
  summary: { ok: number; warn: number; error: number };
  recoveryNeeded: boolean;
}

const STATUS_TONE: Record<DiagnosticCheck['status'], BadgeTone> = {
  ok: 'success',
  warn: 'warning',
  error: 'danger',
};

export function DiagnosticsPage(): React.ReactElement {
  const [report, setReport] = useState<DoctorReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const data = await client.getDiagnostics();
      setReport(data as unknown as DoctorReport);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const downloadReport = (): void => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'diagnostics.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main role="main" aria-label="Diagnóstico">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Diagnóstico del Content Manager</h1>
          {report && (
            <span className="cm-page-header__subtitle">
              Repo: {report.repoRoot} · Node {report.nodeVersion}
            </span>
          )}
        </div>
        <div className="cm-page-header__actions">
          <button type="button" onClick={() => void load()} disabled={loading}>
            <Icon name="refresh" size={14} />
            <span>Actualizar</span>
          </button>
          {report && (
            <button type="button" className="btn--primary" onClick={downloadReport}>
              <Icon name="download" size={14} />
              <span>Descargar informe</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="cm-feedback cm-feedback--error" role="alert">
          <span className="cm-feedback__content">
            <Icon name="alert-triangle" size={15} />
            <span>{error}</span>
          </span>
        </div>
      )}

      {loading && !report && <TableSkeleton rows={5} label="Cargando…" />}

      {report && (
        <>
          <div className="cm-kpi-grid" aria-label="Resumen de diagnóstico">
            <div className="cm-kpi-card cm-kpi-card--success">
              <span className="cm-kpi-card__label">Correctos</span>
              <strong className="cm-kpi-card__value">{report.summary.ok}</strong>
            </div>
            <div className={`cm-kpi-card${report.summary.warn > 0 ? ' cm-kpi-card--warning' : ''}`}>
              <span className="cm-kpi-card__label">Advertencias</span>
              <strong className="cm-kpi-card__value">{report.summary.warn}</strong>
            </div>
            <div className={`cm-kpi-card${report.summary.error > 0 ? ' cm-kpi-card--danger' : ''}`}>
              <span className="cm-kpi-card__label">Errores</span>
              <strong className="cm-kpi-card__value">{report.summary.error}</strong>
            </div>
            <div className="cm-kpi-card">
              <span className="cm-kpi-card__label">Recuperación</span>
              <strong className="cm-kpi-card__value">
                {report.recoveryNeeded ? 'Pendiente' : 'Limpia'}
              </strong>
            </div>
          </div>

          <section className="cm-section">
            <div className="cm-card__header">
              <h2>Chequeos de salud</h2>
              <p className="cm-field__hint">
                <strong>Resumen:</strong> {report.summary.ok} ok, {report.summary.warn}{' '}
                advertencias, {report.summary.error} errores
                {report.recoveryNeeded && ' — recuperación pendiente'}
              </p>
            </div>

            <ul
              role="list"
              aria-label="Chequeos de diagnóstico"
              style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
            >
              {report.checks.map((check) => (
                <li
                  key={check.name}
                  style={{
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.7rem 0.9rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <Badge tone={STATUS_TONE[check.status]}>
                      {DIAGNOSTIC_STATUS_LABEL[check.status]}
                    </Badge>
                    <strong>{check.name}</strong>
                    <span style={{ color: 'var(--color-muted)' }}>{check.message}</span>
                  </div>
                  {check.remediation && (
                    <p className="cm-field__hint">Remedio: {check.remediation}</p>
                  )}
                </li>
              ))}
            </ul>
            <p className="cm-field__hint" style={{ marginTop: '0.85rem' }}>
              El informe se redacta antes de salir del servidor: sin rutas absolutas, credenciales
              ni valores tipo token.
            </p>
          </section>
        </>
      )}
    </main>
  );
}
