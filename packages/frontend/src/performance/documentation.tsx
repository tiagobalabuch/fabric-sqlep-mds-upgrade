import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import App from '@/App';
import { operationalAttempts } from './documentation-adapter';
import './styles.css';

Object.defineProperty(window, '__documentation', { value: { operationalAttempts } });

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackRender={({ error }) => <p role="alert">
    Documentation preview failed: {error instanceof Error ? error.message : String(error)}
  </p>}>
    <aside aria-label="Synthetic documentation preview" className="sticky top-0 z-50 border-b border-border bg-muted px-400 py-200 text-200 text-muted-foreground">
      <strong>Synthetic preview. No live APIs or saves.</strong>{' '}
      <span id="tour-caption">Current app UI with generated saved states; not hosted verification.</span>
    </aside>
    <App />
  </ErrorBoundary>,
);
