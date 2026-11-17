import { ArrowRight, ArrowUpRight, Folder } from 'lucide-react';
import type { FabricEndpoint, MigrationRecord } from '@rayfin-app/shared';
import { isGuid, type MigrationPlan } from '@/lib/migration';
import { discoveryError, type WorkspaceInventory } from '@/services/fabric-discovery';
import { CapacityDetails, DomainBadge, EndpointInventory, TagList } from './EndpointInventory';
import type { InventoryEndpoint } from '@/lib/inventory';
import type { DiscoveryController } from '@/hooks/use-persistent-discovery';
import { Identifier, MetadataProperty, RelativeTime } from './MetadataPresentation';
import type { InventoryRemovalTarget } from '@/services/discovery-store';

export function ItemOverview({ plan, records, discovery, checking, onCheckVersion, item, onRecord, onEndpoint, onWorkspace, onDiscoveryRun, busy = false, onRemove, removalBlocked }: {
  plan: MigrationPlan; record?: MigrationRecord; item?: WorkspaceInventory;
  records: MigrationRecord[]; onRecord(record: MigrationRecord): void;
  discovery?: DiscoveryController; checking?: string;
  onCheckVersion?(row: InventoryEndpoint, operationId?: string): void;
  onEndpoint(endpoint: FabricEndpoint): void; onWorkspace(): void;
  onDiscoveryRun?(runId: string): void; busy?: boolean;
  onRemove?(target: InventoryRemovalTarget): void; removalBlocked?: boolean;
}) {
  const workspaceOnly = plan.kind === 'workspace';
  const endpoint = item?.endpoints.find(value => value.id === plan.endpointId);
  const workspaceId = item?.workspace.id || plan.workspaceId;
  const tags = workspaceOnly ? item?.workspace.tags : endpoint?.tags;
  const runId = item?.observation?.runId;
  const runAvailable = Boolean(runId && onDiscoveryRun);
  const observationHelp = 'When MD SyncLens saved discovery information for this workspace. Partial scans can retain older endpoint information. This is not a metadata synchronization or capacity health-check timestamp.';
  return <section aria-label="Selected item information" className="space-y-500">
    <section aria-labelledby="item-details-heading" className="resource-details rounded-2xl border border-border bg-card p-500 md:p-600">
      <header><h2 id="item-details-heading" className="text-400 font-semibold">Item details</h2></header>
      <div className="resource-details-grid mt-500">
      <section aria-label="Workspace and item identifiers" className="min-w-0">
        <dl className="metadata-properties">
          <MetadataProperty label="Workspace"><span className="inline-flex max-w-full flex-wrap items-center gap-100"><Folder aria-hidden="true" className="icon-size-200 shrink-0 text-muted-foreground" />{workspaceOnly && isGuid(workspaceId) ? <a className="inline-flex min-h-control max-w-full items-center gap-100 rounded-lg text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Open ${item?.workspace.displayName || plan.name} workspace in Fabric`} title="Open workspace in Fabric" href={`https://app.fabric.microsoft.com/groups/${workspaceId}/list`} target="_blank" rel="noreferrer"><span className="min-w-0 break-words">{item?.workspace.displayName || plan.name}</span><ArrowUpRight aria-hidden="true" className="icon-size-200 shrink-0" /></a> : workspaceOnly ? item?.workspace.displayName || plan.name : item
              ? <button className="min-h-control text-left text-primary hover:underline" disabled={busy} onClick={onWorkspace}>{item.workspace.displayName}</button>
              : plan.workspaceName || 'Not resolved yet'}
            {!workspaceOnly && isGuid(workspaceId) && <a aria-label={`Open ${item?.workspace.displayName || 'workspace'} workspace in Fabric`} title="Open workspace in Fabric" className="inline-flex min-h-control items-center rounded-lg px-100 text-primary hover:bg-accent" href={`https://app.fabric.microsoft.com/groups/${workspaceId}/list`} target="_blank" rel="noreferrer"><ArrowUpRight aria-hidden="true" className="icon-size-200" /></a>}
          </span></MetadataProperty>
          {workspaceId && <MetadataProperty label="Workspace ID"><Identifier full label="workspace ID" value={workspaceId} /></MetadataProperty>}
          {!workspaceOnly && <MetadataProperty label="SQL endpoint ID">{plan.endpointId ? <Identifier full label="endpoint ID" value={plan.endpointId} /> : 'Not resolved yet'}</MetadataProperty>}
          {workspaceOnly && item?.workspace.type && item.workspace.type !== 'Workspace' && <MetadataProperty label="Workspace type">{item.workspace.type}</MetadataProperty>}
          {(workspaceOnly ? item?.workspace.description : endpoint?.description) && <MetadataProperty label="Description">{workspaceOnly ? item?.workspace.description : endpoint?.description}</MetadataProperty>}
          <MetadataProperty label="Domain">{item?.domain && !item.domainError
            ? <><div className="flex min-w-0"><DomainBadge item={item} /></div>{item.domain.description && <p className="mt-100 text-200 text-muted-foreground">{item.domain.description}</p>}</>
            : <span className={`text-200 ${item?.domainError || item?.workspace.domainId ? 'text-warning' : 'text-muted-foreground'}`}>{item?.domainError ? 'Domain lookup unavailable'
              : item?.workspace.domainId === null ? 'No domain assigned'
              : item?.workspace.domainId ? 'Domain name not resolved' : 'Not reported by discovery'}</span>}</MetadataProperty>
          {tags && tags.length > 0 && <MetadataProperty label="Tags"><TagList tags={tags} /></MetadataProperty>}
        </dl>
        {item?.domainError && <p role="alert" className="mt-300 break-words text-200 text-warning">Domain metadata unavailable. {discoveryError(item.domainError)}</p>}
      </section>
      <section aria-label="Capacity information" className="min-w-0">
        {item ? <CapacityDetails item={item} />
          : <p className="text-muted-foreground">Metadata has not been resolved yet. Collect info from this item's inventory entry; progress and errors are in Discovery activity.</p>}
      </section>
    </div>
      <section aria-labelledby="item-discovery-heading" className="mt-500 border-t border-border pt-400">
        <h3 id="item-discovery-heading" tabIndex={0} title="A saved inventory scan or enrichment task. View source run opens its recorded scope, status, timing and errors without starting another scan." className="w-fit text-200 font-semibold text-metadata-foreground">Discovery</h3>
        {item?.observation ? <div className="inventory-observation mt-200 flex min-w-0 flex-wrap items-center justify-between gap-300 text-200">
          <dl className="min-w-0"><MetadataProperty label={<span tabIndex={0} title={observationHelp} aria-describedby="inventory-observation-help">Last inventory observation</span>}>
            <RelativeTime value={item.observation.lastSeenAt} />
          </MetadataProperty></dl>
          {runId && <div className="flex min-w-0 flex-wrap items-center gap-200"><button disabled={busy || !runAvailable} title={runAvailable ? 'Open this saved discovery run without starting another scan' : 'This run is not available in your loaded discovery history'} className="inline-flex min-h-control items-center gap-100 rounded-lg text-left text-primary hover:underline disabled:text-muted-foreground" onClick={() => { if (onDiscoveryRun) onDiscoveryRun(runId); }}>View source run<ArrowRight aria-hidden="true" className="icon-size-200" /></button>
            {!runAvailable && <><span className="text-metadata-foreground">Source run not available in loaded history.</span><Identifier label="discovery run ID" value={runId} /></>}</div>}
        </div> : <p className="mt-200 text-200 text-metadata-foreground">No saved inventory observation is available.</p>}
        <p id="inventory-observation-help" className="sr-only">{observationHelp}</p>
        {item?.observation?.notSeenInLatestFullScan && <p className="mt-200 text-200 text-warning">Not seen in the latest full scan. Last-known information is retained.</p>}
      </section>
    </section>
    {workspaceOnly && item && discovery && <section className="rounded-2xl border border-border bg-card p-500">
      {item.endpointError && <p role="alert" className="mt-300 break-words text-warning">{discoveryError(item.endpointError)} The endpoint list is incomplete.</p>}
      <EndpointInventory workspaceView={item.workspace.id} discovery={discovery} records={records} busy={busy} checking={checking}
        onRemove={onRemove} removalBlocked={removalBlocked}
        onCheckVersion={onCheckVersion} onSelect={endpoint => onEndpoint(endpoint)} onOpen={onRecord}
        onWorkspace={onWorkspace} />
    </section>}
  </section>;
}
