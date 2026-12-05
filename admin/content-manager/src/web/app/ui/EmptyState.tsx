import { Icon, type IconName } from './Icon.tsx';

export function EmptyState({
  icon = 'package',
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  action?: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="cm-empty-state">
      <div className="cm-empty-state__icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </div>
      <p className="cm-empty-state__title">{title}</p>
      {description && <p className="cm-empty-state__desc">{description}</p>}
      {action && <div className="cm-empty-state__action">{action}</div>}
    </div>
  );
}
