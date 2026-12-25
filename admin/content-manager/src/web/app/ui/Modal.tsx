import { useId } from 'react';
import { useDialog } from '../components/useDialog.ts';
import { Icon } from './Icon.tsx';

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  className?: string;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

export function Modal({
  open,
  title,
  onClose,
  className,
  initialFocusRef,
  children,
}: ModalProps): React.ReactElement | null {
  const titleId = useId();
  const dialogRef = useDialog(open, onClose, { labelId: titleId, initialFocusRef });

  if (!open) return null;

  return (
    <div
      className="cm-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`cm-modal${className ? ` ${className}` : ''}`}
        tabIndex={-1}
      >
        <div className="cm-modal__header">
          <h2 id={titleId} className="cm-modal__title">
            {title}
          </h2>
          <button
            type="button"
            className="btn--ghost btn--icon"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="cm-modal__body">{children}</div>
      </div>
    </div>
  );
}
