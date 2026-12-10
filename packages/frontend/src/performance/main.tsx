import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import { EndpointInventory } from '@/components/EndpointInventory';
import { MigrationCountsHelp } from '@/components/MigrationSummary';
import { MigrationHistory } from '@/components/MigrationHistory';
import { MigrationGuide } from '@/components/MigrationGuide';
import { ResourceInspectorProvider } from '@/components/ResourceInspector';
import { createPerformanceFixture, datasetSizes, type DatasetSize } from './fixtures';
import './styles.css';

const size: DatasetSize = new URLSearchParams(location.search).get('size') === 'large' ? 'large' : 'typical';
const fixture = createPerformanceFixture(size);
const unavailable = () => { throw new Error('Performance lab: operational actions are disabled.'); };
const discovery = {
  snapshot: fixture.snapshot, runs: [], loading: false, running: false, error: '',
  enqueue: async () => unavailable(), reload: async () => unavailable(), stop: unavailable,
};
const control = 'min-h-control rounded-lg border border-border bg-card px-300 py-200 text-200 focus-visible:outline-2 focus-visible:outline-ring';

export function PerformanceLab() {
  const [view, setView] = useState<'inventory' | 'history' | 'guide'>('inventory');
  const [dark, setDark] = useState(false);
  return <main className="mx-auto min-h-screen max-w-screen-2xl space-y-400 p-400 text-foreground sm:p-600">
    <header className="surface-panel space-y-300 rounded-xl border border-border p-400">
      <h1 className="font-heading text-600 font-semibold">Synthetic performance lab</h1>
      <p className="text-300">Fake data only. Backend access and operational actions are disabled. Nothing is saved.</p>
      <p className="text-200 text-muted-foreground">
        {datasetSizes[size].workspaces} workspaces / {fixture.records.length} endpoints / {fixture.events.length} history entries.
        These are adjustable test assumptions, not measured tenant sizes.
      </p>
      <nav aria-label="Performance scenarios" className="flex flex-wrap items-center gap-200">
        <a className={control} href="?size=typical" aria-current={size === 'typical' ? 'page' : undefined}>Typical dataset</a>
        <a className={control} href="?size=large" aria-current={size === 'large' ? 'page' : undefined}>Large dataset (3x)</a>
        <button className={control} aria-pressed={view === 'inventory'} onClick={() => setView('inventory')}>Inventory scenario</button>
        <button className={control} aria-pressed={view === 'history'} onClick={() => setView('history')}>History scenario</button>
        <button className={control} aria-pressed={view === 'guide'} onClick={() => setView('guide')}>Guide scenario</button>
        <button className={control} aria-pressed={dark} onClick={() => {
          document.documentElement.classList.toggle('dark', !dark); setDark(!dark);
        }}>Dark theme</button>
      </nav>
    </header>
    <ResourceInspectorProvider key={size} workspaces={fixture.snapshot.workspaces} records={fixture.records}>
      {view === 'inventory' ? <section aria-label="Synthetic inventory">
        <MigrationCountsHelp />
        <EndpointInventory records={fixture.records} busy={false} discovery={discovery}
          onSelect={() => setView('history')} onOpen={() => setView('history')} />
      </section> : view === 'history' ? <section aria-label="Synthetic history">
        <h2 className="font-heading text-500 font-semibold">Synthetic endpoint history</h2>
        <MigrationHistory events={fixture.events} context={fixture.context} />
      </section> : <section aria-label="Synthetic guide">
        <MigrationGuide onAssessment={() => setView('inventory')} onChooseEndpoint={() => setView('inventory')} />
      </section>}
    </ResourceInspectorProvider>
  </main>;
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary fallbackRender={({ error }) => <p role="alert">
    Performance lab failed: {error instanceof Error ? error.message : String(error)}
  </p>}>
    <PerformanceLab />
  </ErrorBoundary>,
);
