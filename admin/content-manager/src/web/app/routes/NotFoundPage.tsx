import { Link } from 'react-router-dom';
import { EmptyState } from '../ui/EmptyState.tsx';

export function NotFoundPage(): React.ReactElement {
  return (
    <main role="main" aria-label="Página no encontrada">
      <EmptyState
        icon="help"
        title="Página no encontrada"
        description="La ruta que solicitaste no existe en el Content Manager."
        action={
          <Link
            to="/products"
            className="btn--primary"
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              textDecoration: 'none',
            }}
          >
            Volver a Productos
          </Link>
        }
      />
    </main>
  );
}
