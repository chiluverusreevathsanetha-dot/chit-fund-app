import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Layers } from 'lucide-react';
import { APP_ROUTES } from '../constants/routes';
import { Button, Card, CardContent } from '../components/ui';

export function PlannedRoutePage({ title, phaseLabel, summary }) {
  const navigate = useNavigate();

  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-4 py-10 sm:px-8">
        <div className="flex h-10 w-10 items-center justify-center rounded-control border border-border bg-canvas text-ink-secondary">
          <Layers className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </div>
        <div>
          <p className="text-xs font-medium text-brand">{phaseLabel}</p>
          <h1 className="mt-1 text-xl font-semibold text-ink-primary">{title}</h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-ink-secondary">{summary}</p>
        </div>
        <Button
          variant="secondary"
          leftIcon={ArrowLeft}
          onClick={() => navigate(APP_ROUTES.DASHBOARD)}
        >
          Back to Dashboard
        </Button>
      </CardContent>
    </Card>
  );
}
