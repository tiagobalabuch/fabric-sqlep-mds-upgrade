import { ChevronDown, CircleAlert, CircleHelp, Plus, Radar } from 'lucide-react';
import { useState } from 'react';
import { clampedPopupLeft } from '@/lib/popup';
import type { IssueSummary } from '@/services/discovery-issues';

const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg border border-border bg-card px-300 py-200 text-200 font-medium hover:bg-accent disabled:opacity-50';
export function OverviewActions({ review, busy, onDiscovery, onAdd }: {
  review: { summary?: IssueSummary; pending: boolean; error: string };
  busy: boolean; onDiscovery(): void; onAdd(kind: 'workspace' | 'endpoint'): void;
}) {
  const [popupLeft, setPopupLeft] = useState(0);
  const description = review.summary
    ? review.summary.unreviewed ? `${review.summary.unreviewed} finding${review.summary.unreviewed === 1 ? ' needs' : 's need'} review.`
      : `No findings need review.${review.summary.unresolved ? ` ${review.summary.unresolved} acknowledged findings remain unresolved.` : ''} Open scans and run history.`
    : review.pending ? 'Checking finding review state...' : review.error;
  return <div className="flex flex-wrap items-center gap-200">
    <button className={button} disabled={busy} onClick={onDiscovery} aria-describedby="overview-discovery-description"
      title={description || 'Open discovery scans, issues, and run history.'}><Radar aria-hidden="true" className="icon-size-200" />Open discovery
      {Boolean(review.summary?.unreviewed) && <CircleAlert aria-hidden="true" className="icon-size-200 text-warning" />}
      {!review.summary && <CircleHelp aria-hidden="true" className="icon-size-200 text-metadata-foreground" />}</button>
    <span id="overview-discovery-description" className="sr-only">{description || 'Open discovery scans, issues, and run history.'}</span>
    <details className="relative" onToggle={event => {
      if (event.currentTarget.open) setPopupLeft(clampedPopupLeft(event.currentTarget));
    }} onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus();
      }
    }}>
      <summary className={`${button} cursor-pointer list-none`}><Plus aria-hidden="true" className="icon-size-200" />Add existing<ChevronDown aria-hidden="true" className="icon-size-200" /></summary>
      <div style={{ left: popupLeft }} className="absolute top-full z-30 mt-100 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-border bg-card p-200 shadow-lg">
        {([{ kind: 'workspace', label: 'Add existing workspace' }, { kind: 'endpoint', label: 'Add existing SQL endpoint' }] as const).map(item =>
          <button key={item.kind} className={`${button} w-full justify-start border-transparent text-left`} disabled={busy} onClick={event => {
            const menu = event.currentTarget.closest('details');
            if (menu) menu.open = false;
            onAdd(item.kind);
          }}>{item.label}</button>)}
      </div>
    </details>
  </div>;
}
