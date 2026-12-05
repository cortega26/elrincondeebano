export type StatTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger';

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  active = false,
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: StatTone;
  active?: boolean;
  onClick?: () => void;
}): React.ReactElement {
  const className = `cm-kpi-card cm-kpi-card--${tone}${active ? ' is-active' : ''}${
    onClick ? ' is-interactive' : ''
  }`;

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} aria-pressed={active}>
        <span className="cm-kpi-card__label">{label}</span>
        <strong className="cm-kpi-card__value">{value}</strong>
        {hint && <span className="cm-kpi-card__hint">{hint}</span>}
      </button>
    );
  }

  return (
    <div className={className}>
      <span className="cm-kpi-card__label">{label}</span>
      <strong className="cm-kpi-card__value">{value}</strong>
      {hint && <span className="cm-kpi-card__hint">{hint}</span>}
    </div>
  );
}
