import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpRight, X } from 'lucide-react';
import type { FabricDomain, MigrationRecord } from '@rayfin-app/shared';
import { discoveryError, type WorkspaceInventory } from '@/services/fabric-discovery';
import { isGuid } from '@/lib/migration';
import { matchesInventoryDomain } from '@/lib/inventory';
import { Identifier, MetadataProperty, RelativeTime, StatePill } from './MetadataPresentation';

export type ResourceReference = { kind: 'workspace' | 'capacity' | 'domain'; id: string; label: string };
type FilterAction = (resource: ResourceReference) => void;
const link = 'resource-link inline-flex max-w-full items-center rounded-md text-left text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring';
const action = 'inline-flex min-h-control items-center gap-200 rounded-lg border border-input bg-card px-300 py-200 text-200 font-medium hover:bg-accent disabled:opacity-50';
const InspectorContext = createContext<{
  open(resource: ResourceReference, trigger: HTMLElement, filter?: FilterAction): void;
  selected?: ResourceReference;
  panelId: string;
} | null>(null);

export function ResourceLink({ resource, children, className, compact = false, onFilter }: {
  resource: ResourceReference; children: ReactNode; className?: string; compact?: boolean; onFilter?: FilterAction;
}) {
  const inspector = useContext(InspectorContext);
  if (!inspector || !resource.id) return <span className={className}>{children}</span>;
  const selected = inspector.selected?.kind === resource.kind && inspector.selected.id === resource.id;
  return <button type="button" className={`${link} ${compact ? 'min-h-600' : 'min-h-control'} ${selected ? 'bg-accent' : ''} ${className || ''}`}
    data-resource-kind={resource.kind} aria-label={`Inspect ${resource.kind} ${resource.label}`} aria-haspopup="dialog" aria-expanded={selected}
    aria-controls={selected ? inspector.panelId : undefined}
    onClick={event => inspector.open(resource, event.currentTarget, onFilter)}>{children}</button>;
}

export function ResourceInspectorProvider({ children, workspaces, records, domains = [], onOpenWorkspace, onOpenHistory, onSourceRun, busy = false }: {
  children: ReactNode; workspaces: WorkspaceInventory[]; records: MigrationRecord[]; domains?: FabricDomain[];
  onOpenWorkspace?(item: WorkspaceInventory): void; onOpenHistory?(record: MigrationRecord): void;
  onSourceRun?(runId: string): void; busy?: boolean;
}) {
  const panelId = useId();
  const [trail, setTrail] = useState<ResourceReference[]>([]);
  const [origin, setOrigin] = useState<{ trigger: HTMLElement; filter?: FilterAction }>();
  const close = useCallback(() => { setTrail([]); setOrigin(undefined); }, []);
  const open = useCallback((resource: ResourceReference, opener: HTMLElement, filterAction?: FilterAction) => {
    setOrigin({ trigger: opener, filter: filterAction });
    setTrail([resource]);
  }, []);
  const selected = trail.at(-1);
  const filterAction = origin?.filter;
  return <InspectorContext.Provider value={{ open, selected, panelId }}>
    {children}
    {selected && <ResourceInspector panelId={panelId} resource={selected} workspaces={workspaces} records={records} domains={domains}
      trigger={origin?.trigger ?? null} close={close} back={trail.length > 1 ? () => setTrail(current => current.slice(0, -1)) : undefined}
      inspect={resource => setTrail(current => [...current, resource])}
      filter={filterAction ? () => { filterAction(selected); close(); } : undefined}
      busy={busy} onOpenWorkspace={onOpenWorkspace} onOpenHistory={onOpenHistory} onSourceRun={onSourceRun} />}
  </InspectorContext.Provider>;
}

function ResourceInspector({ panelId, resource, workspaces, records, domains, trigger, close, back, inspect, filter, busy,
  onOpenWorkspace, onOpenHistory, onSourceRun }: {
  panelId: string; resource: ResourceReference; workspaces: WorkspaceInventory[]; records: MigrationRecord[]; domains: FabricDomain[];
  trigger: HTMLElement | null; close(): void; back?: () => void; inspect(resource: ResourceReference): void; filter?: () => void;
  busy: boolean; onOpenWorkspace?: (item: WorkspaceInventory) => void; onOpenHistory?: (record: MigrationRecord) => void;
  onSourceRun?: (runId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    const media = window.matchMedia('(max-width: 767px)');
    const present = () => {
      if (element.open) element.close();
      if (media.matches) element.showModal(); else element.show();
    };
    present();
    title.current?.focus({ preventScroll: true });
    media.addEventListener?.('change', present);
    return () => {
      media.removeEventListener?.('change', present);
      element.close();
      if (trigger?.isConnected && !trigger.closest('[hidden], [inert]')) trigger.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
    };
  }, [trigger]);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, [resource.kind, resource.id]);
  const item = resource.kind === 'workspace' ? workspaces.find(item => item.workspace.id === resource.id) : undefined;
  const record = resource.kind === 'workspace' ? records.find(record => record.kind === 'workspace'
    && (record.workspaceId === resource.id || `record:${record.id}` === resource.id)) : undefined;
  const members = resource.kind === 'capacity' ? workspaces.filter(item => item.workspace.capacityId === resource.id)
    : resource.kind === 'domain' ? workspaces.filter(item => matchesInventoryDomain(item, resource.id)) : [];
  const capacityItem = members.find(item => item.capacity && !item.capacityError) ?? members[0];
  const capacity = capacityItem?.capacityError ? null : capacityItem?.capacity;
  const domain = domains.find(domain => domain.id === resource.id)
    ?? workspaces.flatMap(item => item.domainError ? [] : item.domainPath ?? (item.domain ? [item.domain] : [])).find(domain => domain.id === resource.id);
  const domainPath = workspaces.find(item => !item.domainError && item.domainPath?.some(domain => domain.id === resource.id))?.domainPath;
  const name = item?.workspace.displayName || record?.name || (resource.kind === 'capacity' ? capacity?.displayName : domain?.displayName) || resource.label;
  const related = (target: ResourceReference) => target.kind === resource.kind && target.id === resource.id
    ? <span aria-current="location">{target.label}</span>
    : <button className={`${link} min-h-control text-200`} onClick={() => inspect(target)}>{target.label}</button>;
  const leave = (run: () => void) => { close(); run(); };
  const workspaceCapacity = item?.workspace.capacityId;
  const workspaceDomain = item?.workspace.domainId;
  const sourceRun = item?.observation?.runId;
  return <dialog ref={dialog} id={panelId} aria-labelledby={`${panelId}-title`} aria-describedby={`${panelId}-scope`}
    className="resource-inspector bg-card text-card-foreground shadow-elevated"
    onCancel={event => { event.preventDefault(); close(); }}
    onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); close(); } }}>
    <header className="flex items-start justify-between gap-300 border-b border-border p-500">
      <div className="min-w-0">
        {back && <button className={`${link} min-h-control gap-100 text-200`} onClick={back}><ArrowLeft aria-hidden="true" className="icon-size-200" />Back</button>}
        <p className="text-200 capitalize text-muted-foreground">{resource.kind}</p>
        <h2 ref={title} tabIndex={-1} id={`${panelId}-title`} className="break-words font-heading text-500 font-semibold">{name}</h2>
      </div>
      <button className="inline-flex h-control w-control shrink-0 items-center justify-center rounded-lg border border-input hover:bg-accent"
        aria-label="Close resource information" onClick={close}><X aria-hidden="true" className="icon-size-200" /></button>
    </header>
    <div className="space-y-500 p-500">
      <p id={`${panelId}-scope`} className="text-200 text-muted-foreground">Saved inventory information, not live monitoring. Related items reflect the loaded inventory, not the entire tenant.</p>
      {resource.kind === 'workspace' ? <>
        {!item && <p role="status" className="text-200 text-muted-foreground">Discovery metadata is not available for this workspace.</p>}
        {item?.workspace.description && <p className="text-300">{item.workspace.description}</p>}
        <dl className="space-y-300">
          <MetadataProperty label="Capacity">{workspaceCapacity ? related({ kind: 'capacity', id: workspaceCapacity, label: item.capacity?.displayName || 'Assigned capacity' }) : 'Not reported'}</MetadataProperty>
          <MetadataProperty label="Domain">{workspaceDomain ? related({ kind: 'domain', id: workspaceDomain, label: item?.domain && !item.domainError ? item.domain.displayName : 'Domain name not resolved' })
            : workspaceDomain === null ? 'No domain assigned' : 'Not reported'}</MetadataProperty>
          <MetadataProperty label="Provenance">{record?.mode === 'manual' ? 'Added manually' : item ? 'Discovered' : 'Not recorded'}</MetadataProperty>
          <MetadataProperty label="Last inventory observation"><RelativeTime value={item?.observation?.lastSeenAt} /></MetadataProperty>
          {isGuid(resource.id) && <MetadataProperty label="Workspace ID"><Identifier value={resource.id} label="workspace ID" full /></MetadataProperty>}
        </dl>
        {item?.capacityError && <p role="status" className="text-200 text-warning">Capacity details unavailable. {discoveryError(item.capacityError)}</p>}
        {item?.domainError && <p role="status" className="text-200 text-warning">Domain lookup unavailable. {discoveryError(item.domainError)}</p>}
        {item?.observation?.notSeenInLatestFullScan && <p role="status" className="text-200 text-warning">Not seen in the latest full scan. Last-known information is retained.</p>}
        {item && <section aria-label="Related SQL endpoints">
          <h3 className="text-300 font-semibold">Discovered SQL endpoints ({item.endpoints.length}{item.endpointState !== 'complete' ? '+' : ''})</h3>
          {item.endpointState !== 'complete' && <p role="status" className="mt-200 text-200 text-warning">Inventory incomplete. {item.endpointError ? discoveryError(item.endpointError) : 'Endpoint discovery has not completed.'}</p>}
          <ul className="mt-200 divide-y divide-border">{item.endpoints.map(endpoint => <li key={endpoint.id} className="py-200 text-200 [overflow-wrap:anywhere]">{endpoint.displayName}</li>)}</ul>
          {!item.endpoints.length && <p className="mt-200 text-200 text-muted-foreground">{item.endpointState === 'complete' ? 'No endpoints in this saved inventory.' : 'No endpoints have been returned yet.'}</p>}
        </section>}
        <section aria-label="Saved workspace history">
          <h3 className="text-300 font-semibold">History</h3>
          {record ? <><p className="mt-200 text-200 text-muted-foreground">Last saved revision: <RelativeTime value={record.updatedAt} /></p>
            {onOpenHistory && <button className={`${link} min-h-control text-200`} disabled={busy} onClick={() => leave(() => onOpenHistory(record))}>View item history</button>}</>
            : <p className="mt-200 text-200 text-muted-foreground">No saved workspace registration history is available for this identity.</p>}
        </section>
      </> : <>
        {resource.kind === 'capacity' ? <dl className="space-y-300">
          <MetadataProperty label="SKU">{capacity?.sku || 'Not reported'}</MetadataProperty>
          <MetadataProperty label="Region">{capacity?.region || capacityItem?.workspace.capacityRegion || 'Not reported'}</MetadataProperty>
          <MetadataProperty label="Reported capacity state"><StatePill tone={capacity?.state === 'Active' ? 'success' : 'neutral'}>{capacity?.state || 'Unavailable'}</StatePill></MetadataProperty>
          <MetadataProperty label="Capacity ID"><Identifier value={resource.id} label="capacity ID" full /></MetadataProperty>
        </dl> : <>
          {domain?.description && <p className="text-300">{domain.description}</p>}
          {!domain && <p role="status" className="text-200 text-warning">Domain metadata is unavailable; an assignment ID alone does not establish its name or hierarchy.</p>}
          <dl className="space-y-300">
            <MetadataProperty label="Domain ID"><Identifier value={resource.id} label="domain ID" full /></MetadataProperty>
            {domainPath && <MetadataProperty label="Hierarchy"><span className="flex flex-wrap items-center gap-100">{domainPath.slice(0, domainPath.findIndex(domain => domain.id === resource.id) + 1).map((domain, index) =>
              <span key={domain.id} className="inline-flex items-center gap-100">{index > 0 && <span aria-hidden="true">/</span>}{related({ kind: 'domain', id: domain.id, label: domain.displayName })}</span>)}</span></MetadataProperty>}
          </dl>
        </>}
        {resource.kind === 'capacity' && !capacity && <p role="status" className="text-200 text-warning">Capacity details unavailable.{capacityItem?.capacityError && ` ${discoveryError(capacityItem.capacityError)}`}</p>}
        <section aria-label="Related workspaces">
          <h3 className="text-300 font-semibold">{members.length} related workspaces in loaded inventory{resource.kind === 'domain' ? ' (including subdomains)' : ''}</h3>
          <ul className="mt-200 divide-y divide-border">{members.map(item => <li key={item.workspace.id}>{related({ kind: 'workspace', id: item.workspace.id, label: item.workspace.displayName })}</li>)}</ul>
          {!members.length && <p className="mt-200 text-200 text-muted-foreground">No related workspaces in the loaded inventory.</p>}
        </section>
      </>}
      <div className="flex flex-wrap gap-200 border-t border-border pt-400">
        {filter && <button className={action} onClick={filter}>Filter inventory</button>}
        {item && onOpenWorkspace && <button className={action} disabled={busy} onClick={() => leave(() => onOpenWorkspace(item))}>Open full details</button>}
        {sourceRun && onSourceRun && <button className={action} disabled={busy} onClick={() => leave(() => onSourceRun(sourceRun))}>View source run</button>}
        {resource.kind === 'workspace' && isGuid(resource.id) && <a className={action} href={`https://app.fabric.microsoft.com/groups/${resource.id}/list`} target="_blank" rel="noreferrer">Open in Fabric<ArrowUpRight aria-hidden="true" className="icon-size-200" /></a>}
      </div>
    </div>
  </dialog>;
}
