import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/ui/Layout.tsx';
import { Button } from '../components/ui/Button.tsx';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <EmptyState
      icon={Compass}
      title="Página no encontrada"
      description="La sección que buscás no existe."
      action={
        <Button variant="primary" onClick={() => navigate('/')}>
          Ir al dashboard
        </Button>
      }
    />
  );
}
