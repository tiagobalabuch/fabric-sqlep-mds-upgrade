import type { DiscoveryError, FabricCapacity, FabricEndpoint, FabricWorkspace, FabricDomain } from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';

export interface WorkspaceInventory {
  workspace: FabricWorkspace;
  endpoints: FabricEndpoint[];
  endpointState: 'pending' | 'scanning' | 'complete' | 'error';
  endpointError: DiscoveryError | null;
  capacity: FabricCapacity | null;
  capacityError: DiscoveryError | null;
  domain?: FabricDomain | null;
  domainPath?: FabricDomain[];
  domainError?: DiscoveryError | null;
  observation?: { runId: string; firstSeenAt: string; lastSeenAt: string; changedAt: string; notSeenInLatestFullScan: boolean };
}

export interface DiscoveryTarget {
  scope: 'environment' | 'workspace' | 'endpoint';
  target: string;
  workspaceId?: string | null;
}

export interface DiscoverySnapshot {
  startedAt: string;
  completedAt: string | null;
  workspaces: WorkspaceInventory[];
  scannedWorkspaces: number;
  totalWorkspaces: number;
  workspaceErrors: { workspace: FabricWorkspace; error: DiscoveryError }[];
  domains?: FabricDomain[];
  domainError?: DiscoveryError | null;
}

export function discoveryError(error: DiscoveryError): string {
  return `${error.message} [${error.code}]${error.requestId ? ` Request ID: ${error.requestId}` : ''}${error.retryAfterSeconds !== null ? ` Retry after ${error.retryAfterSeconds}s.` : ''}`;
}

export async function scanFabric(
  progress: (snapshot: DiscoverySnapshot) => void,
  signal: AbortSignal,
  target?: DiscoveryTarget,
): Promise<DiscoverySnapshot> {
  const client = await getRayfinClient();
  const check = () => signal.throwIfAborted();
  const snapshot: DiscoverySnapshot = { startedAt: new Date().toISOString(), completedAt: null, workspaces: [],
    scannedWorkspaces: 0, totalWorkspaces: 0, workspaceErrors: [], domains: [], domainError: null };
  const candidates: WorkspaceInventory[] = [];
  let lastPublishedAt = -Infinity;
  const publish = (force = false) => {
    check();
    const now = Date.now();
    if (!force && now - lastPublishedAt < 250) return;
    lastPublishedAt = now;
    snapshot.workspaces = candidates.filter(item => item.endpoints.length > 0 || target?.scope === 'workspace');
    snapshot.workspaceErrors = candidates.flatMap(item => item.endpointError ? [{ workspace: item.workspace, error: item.endpointError }] : []);
    progress({ ...snapshot, domains: [...(snapshot.domains ?? [])], workspaceErrors: [...snapshot.workspaceErrors],
      workspaces: snapshot.workspaces.map(item => ({ ...item, endpoints: [...item.endpoints] })) });
  };
  const workspaceIds = new Set<string>();
  const workspaceTokens = new Set<string>();
  let continuationToken = '';
  for (let page = 0; ; page++) {
    check();
    if (page >= 100) throw new Error('Workspace discovery reached 100 pages. The scan is incomplete.');
    const result = await client.functions.discoverWorkspaces.invoke({ continuationToken }, { timeoutMs: 100000 });
    check();
    if (result.error) throw new Error(discoveryError(result.error));
    for (const workspace of result.workspaces) {
      if (workspaceIds.has(workspace.id)) continue;
      workspaceIds.add(workspace.id);
      if (workspace.type.toLowerCase() === 'personal' || workspace.displayName.trim().toLowerCase() === 'my workspace') continue;
      if (target?.scope === 'workspace' && ![workspace.id, workspace.displayName].some(value => value.toLowerCase() === target.target.trim().toLowerCase())) continue;
      if (target?.scope === 'endpoint' && target.workspaceId && workspace.id.toLowerCase() !== target.workspaceId.toLowerCase()) continue;
      candidates.push({ workspace, endpoints: [], endpointState: 'pending', endpointError: null, capacity: null, capacityError: null });
    }
    if (!result.continuationToken) break;
    if (workspaceTokens.has(result.continuationToken)) throw new Error('Workspace continuation token repeated. The scan is incomplete.');
    workspaceTokens.add(result.continuationToken);
    continuationToken = result.continuationToken;
  }
  candidates.sort((a, b) => a.workspace.displayName.localeCompare(b.workspace.displayName));
  snapshot.totalWorkspaces = candidates.length;
  publish(true);
  const capacities = new Map<string, FabricCapacity>();
  const asError = (error: unknown, code: string): DiscoveryError => ({
    code, message: error instanceof Error ? error.message : 'Fabric discovery failed.', requestId: null, retryAfterSeconds: null,
  });
  async function loadCapacities() {
    if (!candidates.some(item => item.workspace.capacityId)) return;
    const tokens = new Set<string>();
    let next = '';
    let capacityError: DiscoveryError | null = null;
    try {
      for (let page = 0; ; page++) {
        check();
        if (page >= 100) throw new Error('Capacity discovery reached 100 pages. Capacity details are incomplete.');
        const result = await client.functions.discoverCapacities.invoke({ continuationToken: next }, { timeoutMs: 100000 });
        check();
        if (result.error) { capacityError = result.error; break; }
        for (const capacity of result.capacities) capacities.set(capacity.id, capacity);
        if (!result.continuationToken) break;
        if (tokens.has(result.continuationToken)) throw new Error('Capacity continuation token repeated. Capacity details are incomplete.');
        tokens.add(result.continuationToken); next = result.continuationToken;
        // List Capacities also permits 50 calls/minute; only additional pages need pacing.
        await new Promise(resolve => setTimeout(resolve, 1300));
      }
    } catch (error) {
      check();
      capacityError = asError(error, 'CapacityUnavailable');
    }
    check();
    for (const item of candidates) {
      const capacityId = item.workspace.capacityId;
      if (!capacityId) continue;
      item.capacity = capacities.get(capacityId) ?? null;
      item.capacityError = item.capacity ? null : capacityError ?? {
        code: 'CapacityNotListed', message: 'Assigned capacity was not returned by List Capacities. The app owner may lack capacity administrator or contributor access.',
        requestId: null, retryAfterSeconds: null,
      };
    }
    publish();
  }
  async function loadDomains() {
    if (!candidates.length) return;
    const domains = new Map<string, FabricDomain>();
    const tokens = new Set<string>();
    let next = '';
    try {
      for (let page = 0; ; page++) {
        check();
        if (page >= 100) throw new Error('Domain discovery reached 100 pages. Domain metadata is incomplete.');
        const result = await client.functions.discoverDomains.invoke({ continuationToken: next }, { timeoutMs: 100000 });
        check();
        if (result.error) { snapshot.domainError = result.error; break; }
        for (const domain of result.domains) {
          if (domains.size >= 20000 && !domains.has(domain.id)) throw new Error('Domain discovery exceeds 20,000 domains. Domain metadata is incomplete.');
          const previous = domains.get(domain.id);
          if (previous && JSON.stringify(previous) !== JSON.stringify(domain)) throw new Error('Domain metadata changed between pages. Rediscover to obtain a consistent hierarchy.');
          domains.set(domain.id, domain);
        }
        if (!result.continuationToken) break;
        if (tokens.has(result.continuationToken)) throw new Error('Domain continuation token repeated. Domain metadata is incomplete.');
        tokens.add(result.continuationToken); next = result.continuationToken;
      }
    } catch (error) {
      check();
      snapshot.domainError = asError(error, 'DomainUnavailable');
    }
    check();
    snapshot.domains = [...domains.values()];
    const resolved = new Map<string, Pick<WorkspaceInventory, 'domain' | 'domainPath' | 'domainError'>>();
    for (const item of candidates) {
      const domainId = item.workspace.domainId;
      if (!domainId) { item.domain = null; item.domainPath = []; item.domainError = null; continue; }
      let result = resolved.get(domainId);
      if (!result) {
        const domain = domains.get(domainId) ?? null;
        const path: FabricDomain[] = [];
        const visited = new Set<string>();
        let current: string | null = domainId;
        let error: DiscoveryError | null = null;
        while (current) {
          if (visited.has(current) || visited.size >= 64) {
            error = asError(new Error('Domain hierarchy is cyclic or exceeds 64 levels. Rediscover or review domain administration.'), 'DomainHierarchyInvalid'); break;
          }
          visited.add(current);
          const entry = domains.get(current);
          if (!entry) {
            error = snapshot.domainError ?? asError(new Error('An assigned domain or its parent was not returned by List Domains. Its hierarchy is unknown.'), 'DomainNotListed'); break;
          }
          path.unshift(entry); current = entry.parentDomainId;
        }
        result = { domain, domainPath: error ? domain ? [domain] : [] : path, domainError: error };
        resolved.set(domainId, result);
      }
      Object.assign(item, result);
    }
    publish();
  }
  async function scanWorkspace(item: WorkspaceInventory) {
    check();
    item.endpointState = 'scanning';
    publish();
    const tokens = new Set<string>();
    const endpointIds = new Set<string>();
    let next = '';
    try {
      for (let page = 0; ; page++) {
        check();
        if (page >= 100) throw new Error('Endpoint discovery reached 100 pages. Results are incomplete.');
        const result = await client.functions.discoverEndpoints.invoke({
          workspaceId: item.workspace.id, continuationToken: next,
        }, { timeoutMs: 100000 });
        check();
        if (result.error) { item.endpointError = result.error; item.endpointState = 'error'; break; }
        for (const endpoint of result.endpoints) {
          if (endpointIds.has(endpoint.id)) continue;
          if (endpointIds.size >= 10000) throw new Error('Workspace has more than 10,000 endpoints. Results are incomplete.');
          endpointIds.add(endpoint.id);
          if (!endpoint.displayName.trim().toLowerCase().startsWith('staginglakehousefordataflows')) item.endpoints.push(endpoint);
        }
        if (!result.continuationToken) { item.endpointState = 'complete'; break; }
        if (tokens.has(result.continuationToken)) throw new Error('Endpoint continuation token repeated. Results are incomplete.');
        tokens.add(result.continuationToken); next = result.continuationToken;
      }
    } catch (error) {
      check();
      item.endpointState = 'error';
      item.endpointError = asError(error, 'DiscoveryIncomplete');
    }
    item.endpoints.sort((a, b) => a.displayName.localeCompare(b.displayName));
    snapshot.scannedWorkspaces++;
    publish();
  }
  let nextWorkspace = 0;
  async function worker() {
    while (nextWorkspace < candidates.length) {
      check();
      await scanWorkspace(candidates[nextWorkspace++]);
    }
  }
  await Promise.all([loadCapacities(), loadDomains(), ...Array.from({ length: Math.min(4, candidates.length) }, () => worker())]);
  snapshot.completedAt = new Date().toISOString();
  publish(true);
  return snapshot;
}
