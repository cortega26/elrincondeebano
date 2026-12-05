// Plan 127 F3.3 + 297: proactive recovery banner — when the recovery journal has
// pending writes, the operator sees a global alert linking to Diagnostics.

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ContentManagerClient } from '../../api/client.ts';
import { Icon } from '../ui/Icon.tsx';

const client = new ContentManagerClient();

interface DiagnosticsReport {
  recoveryNeeded?: boolean;
}

export function RecoveryBanner(): React.ReactElement | null {
  const [recoveryNeeded, setRecoveryNeeded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const check = async (): Promise<void> => {
      try {
        const report = (await client.getDiagnostics()) as DiagnosticsReport;
        if (!cancelled) setRecoveryNeeded(report.recoveryNeeded === true);
      } catch {
        // Diagnostics unavailable — keep the previous state.
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (!recoveryNeeded) {
    return null;
  }

  return (
    <p
      role="alert"
      style={{
        margin: 0,
        padding: '0.5rem 1.5rem',
        background: 'var(--color-warning-bg)',
        color: 'var(--color-warning)',
        borderBottom: '1px solid var(--color-warning-border)',
        fontSize: 'var(--text-sm)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
      }}
    >
      <Icon name="alert-triangle" size={15} />
      <span>
        Hay una escritura sin recuperar en el catálogo. Revisa{' '}
        <Link to="/diagnostics" style={{ fontWeight: 700, color: 'inherit' }}>
          Diagnósticos
        </Link>{' '}
        antes de seguir editando.
      </span>
    </p>
  );
}
