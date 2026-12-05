import { useState } from 'react';
import { getCredentialValue, setCredential, isLoopbackHostname } from './credentialStore.ts';
import { useDialog } from './components/useDialog.ts';
import { Icon } from './ui/Icon.tsx';

function isLoopbackWindow(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return isLoopbackHostname(window.location.hostname);
  } catch {
    return false;
  }
}

export function CredentialPrompt(): React.ReactElement {
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState(() => isLoopbackWindow() || Boolean(getCredentialValue()));
  const isOpen = !saved;
  const dialogRef = useDialog(isOpen, () => setSaved(true));

  function save(): void {
    setCredential(value);
    setValue('');
    setSaved(Boolean(getCredentialValue()));
  }

  if (!saved) {
    return (
      <div className="cm-modal-backdrop" style={{ alignItems: 'center' }}>
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="credential-prompt-title"
          className="cm-modal"
          style={{ width: 'min(420px, 92vw)', padding: '1.25rem' }}
        >
          <h2
            id="credential-prompt-title"
            className="cm-modal__title"
            style={{ marginBottom: '0.5rem' }}
          >
            Launch credential
          </h2>
          <p style={{ marginBottom: '0.85rem', fontSize: 'var(--text-sm)' }}>
            Write operations require the launch credential shown in the server startup log (or set
            via ADMIN_CREDENTIAL).
          </p>
          <input
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') save();
            }}
            placeholder="x-admin-credential"
            autoFocus
            style={{ width: '100%', marginBottom: '0.85rem' }}
          />
          <button type="button" className="btn--primary" onClick={save}>
            Guardar
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setSaved(false)}
      title="Cambiar la credencial de lanzamiento"
      aria-label="Credencial ✓"
      className="btn--sm cm-cred-floating"
    >
      <Icon name="key" size={13} />
      <span>Credencial</span>
      <Icon name="check" size={12} />
    </button>
  );
}
