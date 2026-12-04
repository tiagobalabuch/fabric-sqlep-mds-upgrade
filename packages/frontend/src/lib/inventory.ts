import type { DiscoveryRun, FabricEndpoint, MigrationRecord } from '@rayfin-app/shared';
import type { WorkspaceInventory } from '@/services/fabric-discovery';

export function inventoryMode(record?: Pick<MigrationRecord, 'mode'>) {
  return record && record.mode !== 'auto' ? 'manual' : 'auto';
}

export function inventoryDomainLabel(item?: WorkspaceInventory) {
  if (item?.domainPath?.length) return item.domainPath.map(domain => domain.displayName).join(' / ');
  if (item?.domain) return item.domain.displayName;
  return item?.workspace.domainId === null ? 'Unassigned' : item?.workspace.domainId ? 'Name unavailable' : 'Unknown';
}

export function matchesInventoryDomain(item: WorkspaceInventory | undefined, filter: string) {
  if (filter === 'all') return true;
  if (filter === 'unassigned') return item?.workspace.domainId === null;
  if (filter === 'unknown') return item?.workspace.domainId === undefined
    || Boolean(item?.workspace.domainId && (!item.domain || item.domainError));
  return item?.workspace.domainId === filter || Boolean(item?.domainPath?.some(domain => domain.id === filter));
}

export function inventoryEndpointWorkspaces(workspaces: WorkspaceInventory[]) {
  const endpointWorkspaces = new Map<string, string | null>();
  for (const item of workspaces) {
    for (const endpoint of item.endpoints) {
      const previous = endpointWorkspaces.get(endpoint.id);
      endpointWorkspaces.set(endpoint.id, previous === undefined || previous === item.workspace.id ? item.workspace.id : null);
    }
  }
  return endpointWorkspaces;
}

export function inventoryIndex(workspaces: WorkspaceInventory[], records: MigrationRecord[], runs: DiscoveryRun[]) {
  const latestRuns = new Map<string, DiscoveryRun>();
  for (const run of runs) {
    if (run.registrationId && !latestRuns.has(run.registrationId)) latestRuns.set(run.registrationId, run);
  }

  const workspaceIndex = new Map(workspaces.map(item => [item.workspace.id, item]));
  const endpointIndex = new Set(workspaces.flatMap(item => item.endpoints.map(endpoint => `${item.workspace.id}:${endpoint.id}`)));
  const endpointWorkspaces = inventoryEndpointWorkspaces(workspaces);
  const workspaceRecords = new Map<string, MigrationRecord>();
  const endpointRecords = new Map<string, MigrationRecord>();
  const workspacePending = new Map<string, MigrationRecord[]>();
  const standalone: MigrationRecord[] = [];
  for (const record of records) {
    const latest = latestRuns.get(record.id);
    const resolved = latest && ['Completed', 'Partial'].includes(latest.status) ? latest : undefined;
    const endpointId = record.endpointId || resolved?.resolvedEndpointId;
    const workspaceId = record.workspaceId || resolved?.workspaceId
      || (record.kind !== 'workspace' && endpointId ? endpointWorkspaces.get(endpointId) : undefined);
    if (workspaceId && workspaceIndex.has(workspaceId)) {
      if (record.kind === 'workspace') {
        if (!workspaceRecords.has(workspaceId)) workspaceRecords.set(workspaceId, record);
      } else if (endpointId && endpointIndex.has(`${workspaceId}:${endpointId}`)) {
        const key = `${workspaceId}:${endpointId}`;
        if (!endpointRecords.has(key)) endpointRecords.set(key, record);
      } else {
        const pending = workspacePending.get(workspaceId) ?? [];
        pending.push(record);
        workspacePending.set(workspaceId, pending);
      }
    } else {
      standalone.push(record);
    }
  }
  return { workspaceRecords, endpointRecords, workspacePending, standalone, latestRuns };
}

export interface InventoryEndpoint {
  key: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
  endpointId: string;
  observedAt: string;
  item?: WorkspaceInventory;
  endpoint?: FabricEndpoint;
  record?: MigrationRecord;
}

export function inventoryEndpoints(workspaces: WorkspaceInventory[], index: ReturnType<typeof inventoryIndex>): InventoryEndpoint[] {
  const pending = (record: MigrationRecord, item?: WorkspaceInventory): InventoryEndpoint => ({
    key: `record:${record.id}`, name: record.name, record, item,
    workspaceId: item?.workspace.id || record.workspaceId || '',
    workspaceName: item?.workspace.displayName || record.workspaceId || 'Not resolved',
    endpointId: record.endpointId || '', observedAt: item?.observation?.lastSeenAt || '',
  });
  return [
    ...workspaces.flatMap(item => [
      ...item.endpoints.map(endpoint => ({
        key: `${item.workspace.id}:${endpoint.id}`, name: endpoint.displayName, endpoint, item,
        record: index.endpointRecords.get(`${item.workspace.id}:${endpoint.id}`),
        workspaceId: item.workspace.id, workspaceName: item.workspace.displayName, endpointId: endpoint.id,
        observedAt: item.observation?.lastSeenAt || '',
      })),
      ...(index.workspacePending.get(item.workspace.id) ?? []).map(record => pending(record, item)),
    ]),
    ...index.standalone.filter(record => record.kind !== 'workspace').map(record => pending(record)),
  ];
}
