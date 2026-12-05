export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

export function Badge({
  tone = 'neutral',
  children,
  className,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}): React.ReactElement {
  return (
    <span className={`cm-badge cm-badge--${tone}${className ? ` ${className}` : ''}`}>
      {children}
    </span>
  );
}
