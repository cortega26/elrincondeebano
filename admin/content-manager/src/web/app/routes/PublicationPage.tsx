import { useState, useEffect, useRef, useCallback } from 'react';
import { ContentManagerClient } from '../../api/client.ts';
import type {
  GitStatusResponse,
  PublicationPreviewResponse,
  JobResponse,
  RecoveredPublication,
  MissedPublication,
} from '../../api/client.ts';
import { useFeedback } from '../hooks/useFeedback.ts';
import { useResource } from '../hooks/useResource.ts';
import { Feedback } from '../components/Feedback.tsx';
import { Badge } from '../ui/Badge.tsx';
import { Icon } from '../ui/Icon.tsx';

const client = new ContentManagerClient();

export function PublicationPage(): React.ReactElement {
  const [gitStatus, setGitStatus] = useState<GitStatusResponse | null>(null);
  const [preview, setPreview] = useState<PublicationPreviewResponse | null>(null);
  const [commitMessage, setCommitMessage] = useState('chore(catalog): publication');
  const [publishAt, setPublishAt] = useState('');
  const [job, setJob] = useState<JobResponse | null>(null);
  // Plan 242: the pending-jobs read (plus plan 248's durable-outbox notices,
  // which come straight from the same server response, never inferred here)
  // goes through useResource; the 5 s interval below re-runs it. The read is
  // best-effort — like the old refreshPending, its failures stay silent.
  const jobs = useResource(() => client.listJobs(), []);
  const { feedback, notify, clear } = useFeedback();
  const pendingJobs = jobs.data?.jobs ?? [];
  const recoveredPublications: RecoveredPublication[] = jobs.data?.recovered ?? [];
  const missedPublications: MissedPublication[] = jobs.data?.missed ?? [];
  const [loading, setLoading] = useState(false);
  const [pullStatus, setPullStatus] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<string | null>(null);
  const [previewJob, setPreviewJob] = useState<JobResponse | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const stopPreviewPolling = useCallback(() => {
    if (previewPollRef.current !== null) {
      clearInterval(previewPollRef.current);
      previewPollRef.current = null;
    }
  }, []);

  const pollJob = useCallback(
    (jobId: string) => {
      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const result = await client.getJob(jobId);
          setJob(result);
          if (
            result.status === 'completed' ||
            result.status === 'failed' ||
            result.status === 'cancelled'
          ) {
            stopPolling();
          }
        } catch {
          stopPolling();
        }
      }, 1000);
    },
    [stopPolling]
  );

  useEffect(() => {
    // Plan 097: git status refreshes every 30s while the page is open.
    const timer = setInterval(() => void refreshGitStatus().catch(() => {}), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => jobs.reload(), 5_000);
    return () => clearInterval(timer);
  }, [jobs.reload]);

  useEffect(() => {
    return () => {
      stopPolling();
      stopPreviewPolling();
    };
  }, [stopPolling, stopPreviewPolling]);

  // Plan 211: build+preview block — trigger, 1s poll like publication
  // jobs, open loopback preview, downloadable PR evidence. The disabled
  // state reads server truth: the local job plus the polled pending list
  // (a second build while running is 409 PREVIEW_BUSY server-side).
  const pollPreviewJob = useCallback(
    (jobId: string) => {
      stopPreviewPolling();
      previewPollRef.current = setInterval(async () => {
        try {
          const result = await client.getJob(jobId);
          setPreviewJob(result);
          if (
            result.status === 'completed' ||
            result.status === 'failed' ||
            result.status === 'cancelled'
          ) {
            stopPreviewPolling();
          }
        } catch {
          stopPreviewPolling();
        }
      }, 1000);
    },
    [stopPreviewPolling]
  );

  const previewBusyFromServer = pendingJobs.some(
    (pj) => pj.type === 'build-preview' && (pj.status === 'pending' || pj.status === 'running')
  );
  const previewBusy =
    previewBusyFromServer ||
    (previewJob !== null &&
      (previewJob.status === 'pending' ||
        previewJob.status === 'running' ||
        previewJob.status === 'scheduled'));

  async function handlePreviewBuild(): Promise<void> {
    clear();
    try {
      const result = await client.triggerPreviewBuild();
      setPreviewJob({
        id: result.job_id,
        type: 'build-preview',
        status: result.status,
        progress: 0,
      });
      pollPreviewJob(result.job_id);
      jobs.reload();
    } catch (err) {
      notify('error', (err as Error).message);
      jobs.reload();
    }
  }

  function downloadPreviewEvidence(): void {
    if (!previewJob) return;
    const blob = new Blob([JSON.stringify(previewJob, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `preview-evidence-${previewJob.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handlePreview(): Promise<void> {
    clear();
    setLoading(true);
    try {
      const result = await client.previewPublication();
      setGitStatus(result.git);
      setPreview(result);
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePublish(push: boolean): Promise<void> {
    clear();
    setLoading(true);
    try {
      const iso = publishAt ? new Date(publishAt).toISOString() : undefined;
      const result = await client.publish(commitMessage, push, iso);
      setJob({
        id: result.job_id,
        type: 'publication',
        status: 'scheduled',
        progress: 0,
        scheduled_at: iso,
      });
      pollJob(result.job_id);
      jobs.reload();
    } catch (err) {
      notify('error', (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCancel(): Promise<void> {
    if (!job) return;
    clear();
    try {
      const result = await client.cancelJob(job.id);
      setJob(result);
      stopPolling();
      jobs.reload();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleCancelPending(id: string): Promise<void> {
    clear();
    try {
      await client.cancelJob(id);
      jobs.reload();
      if (job?.id === id) {
        try {
          const updated = await client.getJob(id);
          setJob(updated);
        } catch {
          // ignore
        }
        stopPolling();
      }
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function refreshGitStatus(): Promise<void> {
    clear();
    try {
      const result = await client.getGitStatus();
      setGitStatus(result);
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handleGitPull(): Promise<void> {
    clear();
    setPullStatus(null);
    try {
      const result = await client.gitPull();
      const jobId = result.job_id;
      const poll = async (): Promise<void> => {
        try {
          const jobState = await client.getJob(jobId);
          if (jobState.status === 'completed') {
            const output = (jobState.result as { output?: string } | undefined)?.output ?? '';
            setPullStatus(output ? `Pull ✓ — ${output}` : 'Pull ✓');
            await refreshGitStatus();
          } else if (jobState.status === 'failed') {
            const msg = jobState.error ?? 'Pull fallido';
            setPullStatus(msg);
          } else if (jobState.status === 'cancelled') {
            setPullStatus('Pull cancelado');
          } else {
            window.setTimeout(() => void poll(), 800);
          }
        } catch {
          setPullStatus('Error consultando el pull');
        }
      };
      void poll();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  async function handlePushPending(): Promise<void> {
    clear();
    setPushStatus(null);
    try {
      const result = await client.pushPendingGit();
      const jobId = result.job_id;
      const poll = async (): Promise<void> => {
        try {
          const jobState = await client.getJob(jobId);
          if (jobState.status === 'completed') {
            setPushStatus('Push ✓');
            await refreshGitStatus();
          } else if (jobState.status === 'failed') {
            setPushStatus(jobState.error ?? 'Push fallido');
          } else if (jobState.status === 'cancelled') {
            setPushStatus('Push cancelado');
          } else {
            window.setTimeout(() => void poll(), 800);
          }
        } catch {
          setPushStatus('Error consultando el push');
        }
      };
      void poll();
    } catch (err) {
      notify('error', (err as Error).message);
    }
  }

  // Plan 242: one dismissible alert block, same markup and copy; notices
  // arrive through notify('error', …) and the × clears them.
  const errorText = feedback?.kind === 'error' ? feedback.message : null;

  return (
    <main role="main" aria-label="Publicación">
      <div className="cm-page-header">
        <div className="cm-page-header__title">
          <h1>Publicación</h1>
          <span className="cm-page-header__subtitle">
            Revisa el estado de Git, previsualiza el storefront y publica cambios con seguridad
          </span>
        </div>
      </div>

      {errorText && (
        <Feedback kind="error" onDismiss={clear}>
          {errorText}
        </Feedback>
      )}

      {/* Git status */}
      <section aria-label="Estado de Git" className="cm-card">
        <div className="cm-card__header">
          <h2>Estado de Git</h2>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn--sm" onClick={() => void handleGitPull()}>
              Git pull (rebase)
            </button>
            {gitStatus && gitStatus.ahead > 0 && (
              <button
                type="button"
                className="btn--sm btn--primary"
                onClick={() => void handlePushPending()}
              >
                Empujar commits pendientes
              </button>
            )}
            <button
              type="button"
              className="btn--sm"
              aria-label="Refresh"
              onClick={() => void refreshGitStatus()}
            >
              <Icon name="refresh" size={13} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>
        {pullStatus && (
          <p
            role="status"
            style={{
              fontSize: '0.88rem',
              color: pullStatus.includes('✓') ? 'var(--color-success)' : 'var(--color-warning)',
              marginBottom: '0.5rem',
            }}
          >
            {pullStatus}
          </p>
        )}
        {pushStatus && (
          <p
            role="status"
            style={{
              fontSize: '0.88rem',
              color: pushStatus.includes('✓') ? 'var(--color-success)' : 'var(--color-warning)',
              marginBottom: '0.5rem',
            }}
          >
            {pushStatus}
          </p>
        )}
        {gitStatus ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div
              style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <strong>Rama:</strong> <code>{gitStatus.branch}</code>
              {gitStatus.status_error ? (
                <Badge tone="warning">Estado desconocido</Badge>
              ) : (
                <Badge tone={gitStatus.dirty ? 'warning' : 'success'}>
                  {gitStatus.dirty ? 'Con cambios' : 'Limpio'}
                </Badge>
              )}
              {gitStatus.hasConflicts && <Badge tone="danger">Conflictos</Badge>}
              {(gitStatus.ahead > 0 || gitStatus.behind > 0) && (
                <Badge tone="warning">
                  ↑{gitStatus.ahead} ↓{gitStatus.behind}
                </Badge>
              )}
            </div>
            {gitStatus.staged.length > 0 && (
              <div>
                <strong>En staging ({gitStatus.staged.length}):</strong>
                <ul style={{ margin: '0.25rem 0', paddingLeft: '1.5rem', fontSize: '0.86rem' }}>
                  {gitStatus.staged.map((f) => (
                    <li key={f}>
                      <code>{f}</code>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {gitStatus.unstaged.length > 0 && (
              <div>
                <strong>Modificados ({gitStatus.unstaged.length}):</strong>
                <ul style={{ margin: '0.25rem 0', paddingLeft: '1.5rem', fontSize: '0.86rem' }}>
                  {gitStatus.unstaged.map((f) => (
                    <li key={f}>
                      <code>{f}</code>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {gitStatus.untracked.length > 0 && (
              <div>
                <strong>Sin seguimiento ({gitStatus.untracked.length}):</strong>
                <ul style={{ margin: '0.25rem 0', paddingLeft: '1.5rem', fontSize: '0.86rem' }}>
                  {gitStatus.untracked.map((f) => (
                    <li key={f}>
                      <code>{f}</code>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {gitStatus.staged.length === 0 &&
              gitStatus.unstaged.length === 0 &&
              gitStatus.untracked.length === 0 && (
                <p className="cm-field__hint">Sin cambios pendientes.</p>
              )}
          </div>
        ) : (
          <p className="cm-field__hint">
            Haz clic en «Vista previa» o «Actualizar» para consultar el estado de Git.
          </p>
        )}
      </section>

      {/* Preflight */}
      {preview && (
        <section aria-label="Preflight" className="cm-card">
          <div className="cm-card__header">
            <h2>Verificaciones previas</h2>
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.4rem' }}>
            {preview.preflight.checks.map((check) => (
              <li
                key={check.name}
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  alignItems: 'center',
                  fontSize: 'var(--text-sm)',
                }}
              >
                <Badge
                  tone={
                    check.status === 'pass'
                      ? 'success'
                      : check.status === 'warn'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  <Icon
                    name={
                      check.status === 'pass'
                        ? 'check'
                        : check.status === 'warn'
                          ? 'alert-triangle'
                          : 'x'
                    }
                    size={12}
                  />
                  <span>
                    {check.status === 'pass' ? 'OK' : check.status === 'warn' ? 'Aviso' : 'Error'}
                  </span>
                </Badge>
                <span>
                  <strong>{check.name}:</strong> {check.message}
                </span>
              </li>
            ))}
            {preview.preflight.validations && (
              <>
                {(
                  [
                    ['products-schema', preview.preflight.validations.products],
                    ['category-schema', preview.preflight.validations.categories],
                    ['storefront-schema', preview.preflight.validations.storefront],
                  ] as const
                ).map(([label, validation]) => (
                  <li
                    key={label}
                    style={{
                      display: 'flex',
                      gap: '0.5rem',
                      alignItems: 'center',
                      fontSize: 'var(--text-sm)',
                    }}
                  >
                    <Badge tone={validation.ok ? 'success' : 'danger'}>
                      <Icon name={validation.ok ? 'check' : 'x'} size={12} />
                      <span>{validation.ok ? 'Válido' : 'Error'}</span>
                    </Badge>
                    <span>
                      <strong>{label}:</strong>{' '}
                      {validation.ok ? 'Válido' : validation.errors.join('; ')}
                    </span>
                  </li>
                ))}
              </>
            )}
          </ul>
        </section>
      )}

      {/* Publication actions */}
      <section aria-label="Acciones de publicación" className="cm-card">
        <div className="cm-card__header">
          <h2>Publicar cambios</h2>
        </div>
        <div className="cm-form">
          <label className="cm-field">
            <span className="cm-field__label">Mensaje de commit:</span>
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
            />
          </label>
          <div className="cm-field">
            <label className="cm-field">
              <span className="cm-field__label">Programar para (opcional):</span>
              <input
                type="datetime-local"
                aria-label="Fecha programada"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
              />
            </label>
            <p className="cm-field__hint">
              Vacío = publicación inmediata. Con fecha, la publicación quedará programada y
              pendiente hasta esa hora.
            </p>
            <p
              role="note"
              className="cm-feedback"
              style={{
                background: 'var(--color-warning-bg)',
                borderColor: 'var(--color-warning-border)',
                color: 'var(--color-warning)',
                marginBottom: 0,
              }}
            >
              Nota: las publicaciones programadas se guardan en disco y se recuperan al reiniciar.
              Si el admin está apagado a la hora programada, se publica al arrancar — hasta 24 h de
              retraso (avisadas como «publicado tarde»); pasadas 24 h quedan marcadas como no
              publicadas.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => void handlePreview()} disabled={loading}>
              Vista previa
            </button>
            <button
              type="button"
              onClick={() => void handlePublish(false)}
              disabled={loading || job?.status === 'running'}
            >
              Commit
            </button>
            <button
              type="button"
              className="btn--primary"
              onClick={() => void handlePublish(true)}
              disabled={loading || job?.status === 'running'}
            >
              Commit + Push
            </button>
            {job &&
              (job.status === 'running' ||
                job.status === 'pending' ||
                job.status === 'scheduled') && (
                <button
                  type="button"
                  className="btn--danger"
                  aria-label="Cancel"
                  onClick={() => void handleCancel()}
                >
                  Cancelar
                </button>
              )}
          </div>
        </div>
      </section>

      {/* Build + preview (plan 211) */}
      <section aria-label="Vista previa del build" className="cm-card">
        <div className="cm-card__header">
          <h2>Vista previa del build</h2>
        </div>
        <p className="cm-field__hint" style={{ marginBottom: '0.75rem' }}>
          Reconstruye el sitio localmente y abre una vista previa para revisar los cambios antes de
          publicar (requiere tener habilitada la vista previa de build en el servidor local).
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" onClick={() => void handlePreviewBuild()} disabled={previewBusy}>
            {previewBusy ? 'Reconstruyendo…' : 'Build + abrir vista previa'}
          </button>
          {previewBusy && <progress aria-label="Build en curso" />}
          {previewJob?.status === 'completed' && (
            <>
              <a
                href="/api/v1/preview/"
                target="_blank"
                rel="noreferrer"
                aria-label="Abrir vista previa →"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <span>Abrir vista previa</span>
                <Icon name="external-link" size={13} />
              </a>
              <button
                type="button"
                className="btn--sm"
                onClick={() => void downloadPreviewEvidence()}
              >
                Descargar evidencia
              </button>
            </>
          )}
        </div>
        {previewJob && (
          <p className="cm-field__hint" style={{ marginTop: '0.5rem' }}>
            Job {previewJob.id} · {previewJob.status} · {previewJob.progress}%
            {previewJob.status === 'failed' && previewJob.error ? ` · ${previewJob.error}` : ''}
          </p>
        )}
      </section>

      {/* Pending / scheduled jobs */}
      <section aria-label="Publicaciones programadas" className="cm-card">
        <div className="cm-card__header">
          <h2>Programadas / pendientes</h2>
          <button type="button" className="btn--sm" onClick={() => jobs.reload()}>
            Actualizar
          </button>
        </div>
        {pendingJobs.length === 0 ? (
          <p className="cm-field__hint">No hay publicaciones programadas.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {pendingJobs.map((pj) => (
              <li
                key={pj.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 0',
                  borderBottom: '1px solid var(--color-border)',
                  fontSize: '0.88rem',
                }}
              >
                <span>
                  <strong>{pj.id}</strong> · {pj.type} · <Badge tone="info">{pj.status}</Badge>
                  {pj.scheduled_at && (
                    <> · programada para {new Date(pj.scheduled_at).toLocaleString()}</>
                  )}
                  {pj.started_at && <> · inicio {new Date(pj.started_at).toLocaleTimeString()}</>}
                  {' · '}
                  {pj.progress}%
                </span>
                {(pj.status === 'pending' || pj.status === 'running') && (
                  <button
                    type="button"
                    className="btn--sm btn--danger"
                    onClick={() => void handleCancelPending(pj.id)}
                    aria-label={`Cancelar ${pj.id}`}
                  >
                    Cancelar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {recoveredPublications.length > 0 && (
          <div
            role="status"
            className="cm-feedback"
            style={{
              marginTop: '0.65rem',
              marginBottom: 0,
              background: 'var(--color-warning-bg)',
              borderColor: 'var(--color-warning-border)',
              color: 'var(--color-warning)',
            }}
          >
            <div>
              <strong>Publicado tarde tras un reinicio:</strong>
              <ul style={{ margin: '0.25rem 0', paddingLeft: '1.25rem' }}>
                {recoveredPublications.map((rp) => (
                  <li key={rp.job_id}>
                    <strong>{rp.job_id}</strong> · {rp.commit_message} — programada para{' '}
                    {new Date(rp.publish_at).toLocaleString()}
                    {rp.fired_at && <> · publicada {new Date(rp.fired_at).toLocaleString()}</>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {missedPublications.length > 0 && (
          <div
            role="alert"
            className="cm-feedback cm-feedback--error"
            style={{ marginTop: '0.65rem', marginBottom: 0 }}
          >
            <div>
              <strong>No publicadas (requieren revisión):</strong>
              <ul style={{ margin: '0.25rem 0', paddingLeft: '1.25rem' }}>
                {missedPublications.map((mp) => (
                  <li key={mp.job_id}>
                    <strong>{mp.job_id}</strong> · {mp.commit_message} — programada para{' '}
                    {new Date(mp.publish_at).toLocaleString()}
                    {mp.error && <> · {mp.error}</>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Job progress */}
      {job && (
        <section aria-label="Progreso del job" className="cm-card">
          <div className="cm-card__header">
            <h2>Job: {job.id}</h2>
            <Badge
              tone={
                job.status === 'completed' ? 'success' : job.status === 'failed' ? 'danger' : 'info'
              }
            >
              {job.status}
            </Badge>
          </div>
          <p className="cm-field__hint">
            <strong>Status:</strong> {job.status}
            {job.started_at && <> · Started: {new Date(job.started_at).toLocaleTimeString()}</>}
            {job.completed_at && (
              <> · Completed: {new Date(job.completed_at).toLocaleTimeString()}</>
            )}
          </p>
          <div
            style={{ margin: '0.65rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <progress
              value={job.progress}
              max={100}
              style={{ flex: 1, height: '1.1rem' }}
              aria-label={`Progress: ${job.progress}%`}
            />
            <span className="cm-field__hint">{job.progress}%</span>
          </div>
          {job.status === 'completed' && job.result != null && (
            <div className="cm-feedback cm-feedback--success" style={{ marginBottom: 0 }}>
              <span>
                <strong>Success:</strong> Commit{' '}
                <code>
                  {typeof job.result === 'object' && job.result !== null && 'commit' in job.result
                    ? String((job.result as Record<string, unknown>).commit)
                    : '—'}
                </code>
                {typeof job.result === 'object' &&
                job.result !== null &&
                'pushed' in job.result &&
                (job.result as Record<string, unknown>).pushed
                  ? ' · Pushed'
                  : null}
              </span>
            </div>
          )}
          {job.status === 'failed' && (
            <div className="cm-feedback cm-feedback--error" style={{ marginBottom: 0 }}>
              <span>
                <strong>Error:</strong> {job.error ?? 'Unknown error'}
              </span>
            </div>
          )}
          {job.status === 'cancelled' && (
            <div
              className="cm-feedback"
              style={{
                marginBottom: 0,
                background: 'var(--color-warning-bg)',
                borderColor: 'var(--color-warning-border)',
                color: 'var(--color-warning)',
              }}
            >
              Job cancelled.
            </div>
          )}
        </section>
      )}
    </main>
  );
}
