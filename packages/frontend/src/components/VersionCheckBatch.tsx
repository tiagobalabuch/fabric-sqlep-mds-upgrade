import { useState } from 'react';
import type { VersionQueueItem } from '@/lib/version-queue';
import { InventoryPagination } from './InventoryNavigation';
import { StatePill } from './MetadataPresentation';

export function VersionCheckBatch({ active, items, onCancel }: { active: boolean; items: VersionQueueItem[]; onCancel(): void }) {
  const [page, setPage] = useState(0);
  if (!items.length) return null;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(items.length / 25) - 1));
  return <section aria-label="Version check batch" className="min-w-0 rounded-xl border border-border bg-card p-300">
    <div className="flex flex-wrap items-center justify-between gap-200">
      <div><h2 className="text-300 font-semibold">Version checks</h2><p role="status" className="text-200 text-metadata-foreground">{items.filter(item => item.state === 'Recorded').length} attempts recorded · {items.filter(item => ['Queued', 'Checking'].includes(item.state)).length} pending · {items.filter(item => item.state === 'Not submitted').length} not submitted{items.some(item => item.state === 'Outcome uncertain') && ` · ${items.filter(item => item.state === 'Outcome uncertain').length} outcome uncertain`}</p></div>
      {active && <button className="min-h-control rounded-lg px-200 text-200 text-primary hover:bg-accent" onClick={onCancel}>Cancel pending checks</button>}
    </div>
    <p className="mt-100 text-200 text-metadata-foreground">Read-only, one endpoint at a time. Unavailable checks are not automatically retried. Cancelling does not abandon the current request or its saved trace.</p>
    <details className="mt-200"><summary className="min-h-control cursor-pointer text-200 font-medium text-primary">Per-endpoint results</summary>
      <ul aria-label="Queued version checks" className="divide-y divide-border">{items.slice(currentPage * 25, (currentPage + 1) * 25).map(item => <li key={item.key} className="min-w-0 py-200 text-200">
        <div className="flex flex-wrap items-center justify-between gap-200"><span className="min-w-0 break-words font-medium">{item.name}</span><StatePill tone={item.attempt?.state === 'Failed' ? 'danger' : item.state === 'Outcome uncertain' || item.attempt && ['Unavailable', 'Unknown', 'Unmapped'].includes(item.attempt.state) ? 'warning' : item.state === 'Checking' ? 'info' : 'neutral'}>{item.attempt?.state || item.state}</StatePill></div>
        {item.message && <p className="mt-100 break-words text-metadata-foreground">{item.message}</p>}
      </li>)}</ul>
      <InventoryPagination label="Version check results" total={items.length} page={currentPage} pageSize={25} onChange={setPage} />
    </details>
  </section>;
}
