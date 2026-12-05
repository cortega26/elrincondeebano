import { useId } from 'react';
import { useDialog } from '../components/useDialog.ts';
import { Icon } from './Icon.tsx';

export interface DrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  width?: 'md' | 'lg';
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export function Drawer({
  open,
  title,
  subtitle,
  onClose,
  width = 'lg',
  headerActions,
  children,
}: DrawerProps): React.ReactElement | null {
  const titleId = useId();
  const dialogRef = useDialog(open, onClose, { labelId: titleId });

  if (!open) return null;

  return (
    <div
      className="cm-drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`cm-drawer cm-drawer--${width}`}
        tabIndex={-1}
      >
        <div className="cm-drawer__header">
          <div className="cm-drawer__title-group">
            <h2 id={titleId} className="cm-drawer__title">
              {title}
            </h2>
            {subtitle && <p className="cm-drawer__subtitle">{subtitle}</p>}
          </div>
          <div className="cm-drawer__header-actions">
            {headerActions}
            <button
              type="button"
              className="btn--ghost btn--icon"
              onClick={onClose}
              aria-label="Cerrar panel"
              title="Cerrar (Esc)"
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        </div>
        <div className="cm-drawer__body">{children}</div>
      </div>
    </div>
  );
}
