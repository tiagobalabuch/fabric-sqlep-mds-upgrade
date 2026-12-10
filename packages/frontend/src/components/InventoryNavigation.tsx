import { useDeferredValue, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown } from 'lucide-react';

const button = 'min-h-control rounded-lg px-300 py-200 text-200 font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40';

export function CursorPagination({ label, page, count, pending, hasNext, onFirst, onPrevious, onNext, noun = 'rows' }: {
  label: string; page: number; count: number; pending: boolean; hasNext: boolean;
  onFirst(): void; onPrevious(): void; onNext(): void;
  noun?: string;
}) {
  return <nav aria-label={`${label} pagination`} className="flex flex-wrap items-center justify-between gap-200 py-300 text-200 text-metadata-foreground">
    <p role="status">{pending ? 'Loading page...' : `${page > 0 || hasNext ? `Page ${page + 1} · ` : ''}${count} ${noun} shown`}</p>
    {(page > 0 || hasNext) && <div className="flex flex-wrap gap-100"><button className={button} disabled={pending || page === 0} onClick={onFirst}>First</button><button className={button} disabled={pending || page === 0} onClick={onPrevious}>Previous</button><button className={button} disabled={pending || !hasNext} onClick={onNext}>Next</button></div>}
  </nav>;
}

export function InventoryPagination({ label, total, page, pageSize, onChange, onPageSize }: {
  label: string;
  total: number;
  page: number;
  pageSize: number;
  onChange(page: number): void;
  onPageSize?(size: number): void;
}) {
  const pages = Math.ceil(total / pageSize);
  if (!total) return null;
  return <nav aria-label={`${label} pagination`} className="flex flex-wrap items-center justify-between gap-200 py-300 text-200 text-muted-foreground">
    <p role="status">{page * pageSize + 1}-{Math.min((page + 1) * pageSize, total)} of {total.toLocaleString()} {label.toLowerCase()}</p>
    {onPageSize && <label className="flex items-center gap-200">Rows <select aria-label="Rows per page" className="min-h-control rounded-lg border border-border bg-card px-200 text-200" value={pageSize} onChange={event => onPageSize(event.target.value === '50' ? 50 : 25)}><option value="25">25</option><option value="50">50</option></select></label>}
    {pages > 1 && <div className="flex flex-wrap items-center gap-100">
      <button className={button} disabled={page === 0} onClick={() => onChange(0)} aria-label={`First ${label.toLowerCase()} page`}>First</button>
      <button className={button} disabled={page === 0} onClick={() => onChange(page - 1)} aria-label={`Previous ${label.toLowerCase()} page`}>Previous</button>
      <span className="px-200">Page {page + 1} of {pages.toLocaleString()}</span>
      <button className={button} disabled={page === pages - 1} onClick={() => onChange(page + 1)} aria-label={`Next ${label.toLowerCase()} page`}>Next</button>
      <button className={button} disabled={page === pages - 1} onClick={() => onChange(pages - 1)} aria-label={`Last ${label.toLowerCase()} page`}>Last</button>
    </div>}
  </nav>;
}

export function InventoryFilter({ label, allLabel, options, value, onChange, open, onOpenChange, showIdentifiers = true }: {
  label: string;
  allLabel: string;
  options: { id: string; name: string }[];
  value: string;
  onChange(value: string): void;
  open: boolean;
  onOpenChange(open: boolean): void;
  showIdentifiers?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const needle = useDeferredValue(query.trim().toLowerCase());
  const matches = options.filter(option => `${option.name} ${option.id}`.toLowerCase().includes(needle));
  const currentPage = Math.min(page, Math.max(0, Math.ceil(matches.length / 10) - 1));
  function choose(id: string) {
    onChange(id);
    setQuery(''); setPage(0);
    onOpenChange(false);
  }
  return <Popover.Root open={open} onOpenChange={next => {
    if (!next) { setQuery(''); setPage(0); }
    onOpenChange(next);
  }}>
    <Popover.Trigger className={`filter-trigger inline-flex min-h-control min-w-0 max-w-field items-center justify-between gap-200 rounded-lg border px-300 py-200 text-300 font-medium ${value !== 'all' ? 'border-primary/40 text-primary' : 'border-input text-foreground'}`}>
      <span className="min-w-0 truncate">{label}: {value === 'all' ? allLabel : options.find(option => option.id === value)?.name ?? value}</span><ChevronDown aria-hidden="true" className={`icon-size-200 shrink-0 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
    </Popover.Trigger>
    <Popover.Portal>
    <Popover.Content aria-label={`${label} filter options`} align="start" collisionPadding={16} sideOffset={4}
      className="filter-popover space-y-200 overflow-y-auto overscroll-contain rounded-xl border border-input bg-popover bg-popover-sheen p-300 text-popover-foreground shadow-elevated">
      <input aria-label={`Search ${label.toLowerCase()} options`} placeholder={showIdentifiers ? 'Type a name or ID' : 'Type a status'} value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} className="min-h-control w-full min-w-0 rounded-lg border border-border bg-background px-300 py-200 text-300" />
      <button className={`${button} flex w-full items-center justify-between text-left`} aria-pressed={value === 'all'} onClick={() => choose('all')}>{allLabel}{value === 'all' && <Check aria-hidden="true" className="icon-size-200" />}</button>
      <ul aria-label={`${label} options`} className="space-y-100">
        {matches.slice(currentPage * 10, (currentPage + 1) * 10).map(option => <li key={option.id}><button className={`${button} w-full text-left`} aria-pressed={value === option.id} onClick={() => choose(option.id)}>
          <span className="flex items-center justify-between gap-200"><span className="break-words">{option.name}</span>{value === option.id && <Check aria-hidden="true" className="icon-size-200 shrink-0" />}</span>{' '}
          {showIdentifiers && <span className="block truncate text-200 font-normal text-muted-foreground">{option.id}</span>}
        </button></li>)}
      </ul>
      {!matches.length && <p className="text-200 text-muted-foreground">No matching options.</p>}
      <InventoryPagination label={`${label} options`} total={matches.length} page={currentPage} pageSize={10} onChange={setPage} />
    </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
