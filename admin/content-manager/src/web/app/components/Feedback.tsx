import { useEffect, useState } from 'react';
import { Icon } from '../ui/Icon.tsx';

// Plan 093 + 297: one feedback pattern for the whole app — dismissible banner,
// role="status" for success/info, role="alert" for errors; successes
// auto-dismiss after 5s, errors persist until dismissed.

export type FeedbackKind = 'success' | 'error' | 'info';

export function Feedback({
  kind,
  children,
  onDismiss,
}: {
  kind: FeedbackKind;
  children: string;
  onDismiss?: () => void;
}): React.ReactElement | null {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    setVisible(true);
  }, [children, kind]);

  useEffect(() => {
    if (kind !== 'success') return;
    const timer = setTimeout(() => {
      setVisible(false);
      onDismiss?.();
    }, 5000);
    return () => clearTimeout(timer);
  }, [kind, children, onDismiss]);

  if (!visible) return null;

  const iconName = kind === 'error' ? 'alert-triangle' : kind === 'success' ? 'check' : 'activity';

  return (
    <div
      className={`cm-feedback cm-feedback--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      <span className="cm-feedback__content">
        <Icon name={iconName} size={15} />
        <span>{children}</span>
      </span>
      <button
        type="button"
        className="cm-feedback__close"
        onClick={() => {
          setVisible(false);
          onDismiss?.();
        }}
        aria-label="Descartar aviso"
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
