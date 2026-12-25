import { useRef, useState } from 'react';
import type { ProductResponse } from '../../api/client.ts';
import { Modal } from '../ui/Modal.tsx';

export function DuplicateProductModal({
  product,
  onCancel,
  onConfirm,
}: {
  product: ProductResponse;
  onCancel: () => void;
  onConfirm: (name: string) => Promise<void>;
}): React.ReactElement {
  const [name, setName] = useState(`${product.name ?? 'Producto'} (copia)`);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const trimmed = name.trim();

  async function submit(): Promise<void> {
    if (!trimmed) {
      setError('Escribe un nombre para la copia.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onConfirm(trimmed);
    } catch (err) {
      setError((err as Error).message || 'No se pudo duplicar el producto.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Duplicar producto"
      onClose={() => {
        if (!busy) onCancel();
      }}
      initialFocusRef={inputRef}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="cm-field__hint" style={{ marginBottom: '0.75rem' }}>
          Se creará una copia de <strong>{product.name}</strong> con el nombre que elijas.
        </p>
        <div className="cm-field">
          <label className="cm-field__label" htmlFor="duplicate-product-name">
            Nombre de la copia
          </label>
          <input
            ref={inputRef}
            id="duplicate-product-name"
            value={name}
            onChange={(e) => {
              setName(e.currentTarget.value);
              if (error) setError(null);
            }}
            required
            disabled={busy}
          />
        </div>
        {error && (
          <p role="alert" className="cm-field__error">
            {error}
          </p>
        )}
        <div className="cm-modal__footer">
          <button type="button" className="btn--ghost" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" className="btn--primary" disabled={busy || !trimmed}>
            {busy ? 'Duplicando…' : 'Duplicar producto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmProductActionModal({
  title,
  confirmLabel,
  tone = 'primary',
  busy = false,
  onCancel,
  onConfirm,
  children,
}: {
  title: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  return (
    <Modal open title={title} onClose={onCancel} initialFocusRef={cancelRef}>
      {children}
      <div className="cm-modal__footer">
        <button
          ref={cancelRef}
          type="button"
          className="btn--ghost"
          onClick={onCancel}
          disabled={busy}
        >
          Cancelar
        </button>
        <button
          type="button"
          className={tone === 'danger' ? 'btn--danger' : 'btn--primary'}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? 'Procesando…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
