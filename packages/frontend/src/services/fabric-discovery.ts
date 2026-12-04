import type { AuditedDiscoveryPage, DiscoveryCoverage, DiscoveryError, FabricCapacity, FabricEndpoint, FabricWorkspace, FabricDomain } from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import { DiscoveryAuditError, type DiscoveryAuditWriter } from './discovery-audit';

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
  coverage?: DiscoveryCoverage;
  observedWorkspaceIds?: string[];
  checkedWorkspaceResults?: WorkspaceInventory[];
}

export function discoveryError(error: DiscoveryError): string {
  return `${error.message} [${error.code}]${error.requestId ? ` Request ID: ${error.requestId}` : ''}${error.retryAfterSeconds !== null ? ` Retry after ${error.retryAfterSeconds}s.` : ''}`;
}

export async function scanFabric(
  progress: (snapshot: DiscoverySnapshot) => void,
  signal: AbortSignal,
  target?: DiscoveryTarget,
  audit?: DiscoveryAuditWriter,
): Promise<DiscoverySnapshot> {
  const client = await getRayfinClient();
  const check = () => signal.throwIfAborted();
  const snapshot: DiscoverySnapshot = { startedAt: new Date().toISOString(), completedAt: null, workspaces: [],
    scannedWorkspaces: 0, totalWorkspaces: 0, workspaceErrors: [], domains: [], domainError: null };
  const candidates: WorkspaceInventory[] = [];
  const coverage: DiscoveryCoverage = { workspacesReturned: 0, personalExcluded: 0, outsideScope: 0, eligibleWorkspaces: 0,
    checkedWorkspaces: 0, workspacesWithEndpoints: 0, emptyWorkspaces: 0, filteredOnlyWorkspaces: 0, failedWorkspaces: 0,
    endpointsReturned: 0, endpointsExcluded: 0 };
  const endpointTotals = new Map<string, { returned: number; excluded: number }>();
  const report: DiscoveryAuditWriter['record'] = async event => { await audit?.record(event); };
  async function invokePage(operation: 'workspaces' | 'endpoints' | 'capacities' | 'domains', continuationToken: string, page: number, workspaceId = '') {
    let result: AuditedDiscoveryPage;
    const callId = crypto.randomUUID();
    if (audit) {
      await report({ kind: 'lifecycle', stage: operation, action: 'call-prepared', correlationId: callId,
        workspaceId: workspaceId || null, title: `${operation}: page ${page + 1} requested`,
        data: { message: 'Function invocation prepared. Only the server API trace establishes an HTTP attempt.', page: page + 1 } });
      try {
        result = await client.functions.discoverInventoryPage.invoke({
          runId: audit.runId, callId, operation, workspaceId, continuationToken, pageNumber: page + 1,
        }, { timeoutMs: 100000 });
      } catch (cause) {
        await report({ kind: 'lifecycle', stage: operation, action: 'invocation-unconfirmed', correlationId: callId,
          workspaceId: workspaceId || null, title: `${operation}: function outcome unconfirmed`, severity: 'warning',
          data: { message: 'The function invocation did not return a usable result. Review correlated server API attempts; no successful collection is inferred.', page: page + 1 } });
        throw cause;
      }
    }
    else {
      const empty = { workspaces: [], endpoints: [], capacities: [], domains: [] };
      if (operation === 'workspaces') result = { ...empty, ...await client.functions.discoverWorkspaces.invoke({ continuationToken }, { timeoutMs: 100000 }) };
      else if (operation === 'endpoints') result = { ...empty, ...await client.functions.discoverEndpoints.invoke({ workspaceId, continuationToken }, { timeoutMs: 100000 }) };
      else if (operation === 'capacities') result = { ...empty, ...await client.functions.discoverCapacities.invoke({ continuationToken }, { timeoutMs: 100000 }) };
      else result = { ...empty, ...await client.functions.discoverDomains.invoke({ continuationToken }, { timeoutMs: 100000 }) };
    }
    await report({ kind: 'lifecycle', stage: operation, action: 'page-received', correlationId: callId,
      workspaceId: workspaceId || null, title: `${operation[0].toUpperCase() + operation.slice(1)} page ${page + 1}`,
      severity: result.error ? 'error' : 'info', data: {
        message: result.error ? discoveryError(result.error).slice(0, 2000) : 'Inventory page parsed. Filtering and saving are tracked separately.',
        page: page + 1, returnedCount: result.error ? null : result[operation].length, errorCode: result.error?.code ?? null,
      } });
    return result;
  }
  let lastPublishedAt = -Infinity;
  const publish = (force = false) => {
    check();
    const now = Date.now();
    if (!force && now - lastPublishedAt < 250) return;
    lastPublishedAt = now;
    snapshot.workspaces = candidates.filter(item => item.endpoints.length > 0 || target?.scope === 'workspace');
    snapshot.checkedWorkspaceResults = candidates.filter(item => item.endpointState === 'complete' || item.endpointState === 'error')
      .map(item => ({ ...item, endpoints: [...item.endpoints] }));
    snapshot.workspaceErrors = candidates.flatMap(item => item.endpointError ? [{ workspace: item.workspace, error: item.endpointError }] : []);
    coverage.eligibleWorkspaces = candidates.length;
    coverage.checkedWorkspaces = snapshot.scannedWorkspaces;
    coverage.workspacesWithEndpoints = candidates.filter(item => item.endpoints.length > 0).length;
    coverage.emptyWorkspaces = candidates.filter(item => item.endpointState === 'complete' && endpointTotals.get(item.workspace.id)?.returned === 0).length;
    coverage.filteredOnlyWorkspaces = candidates.filter(item => item.endpointState === 'complete' && !item.endpoints.length
      && (endpointTotals.get(item.workspace.id)?.returned ?? 0) > 0).length;
    coverage.failedWorkspaces = snapshot.workspaceErrors.length;
    snapshot.coverage = { ...coverage };
    progress({ ...snapshot, domains: [...(snapshot.domains ?? [])], workspaceErrors: [...snapshot.workspaceErrors],
      workspaces: snapshot.workspaces.map(item => ({ ...item, endpoints: [...item.endpoints] })) });
  };
  const workspaceIds = new Set<string>();
  const workspaceTokens = new Set<string>();
  let continuationToken = '';
  for (let page = 0; ; page++) {
    check();
    if (page >= 100) throw new Error('Workspace discovery reached 100 pages. The scan is incomplete.');
    const result = await invokePage('workspaces', continuationToken, page);
    check();
    if (result.error) throw new Error(discoveryError(result.error));
    for (const workspace of result.workspaces) {
      if (workspaceIds.has(workspace.id)) continue;
      workspaceIds.add(workspace.id);
      coverage.workspacesReturned++;
      if (workspace.type.toLowerCase() === 'personal' || workspace.displayName.trim().toLowerCase() === 'my workspace') { coverage.personalExcluded++; continue; }
      if (target?.scope === 'workspace' && ![workspace.id, workspace.displayName].some(value => value.toLowerCase() === target.target.trim().toLowerCase())) { coverage.outsideScope++; continue; }
      if (target?.scope === 'endpoint' && target.workspaceId && workspace.id.toLowerCase() !== target.workspaceId.toLowerCase()) { coverage.outsideScope++; continue; }
      candidates.push({ workspace, endpoints: [], endpointState: 'pending', endpointError: null, capacity: null, capacityError: null });
    }
    if (!result.continuationToken) break;
    if (workspaceTokens.has(result.continuationToken)) throw new Error('Workspace continuation token repeated. The scan is incomplete.');
    workspaceTokens.add(result.continuationToken);
    continuationToken = result.continuationToken;
  }
  candidates.sort((a, b) => a.workspace.displayName.localeCompare(b.workspace.displayName));
  snapshot.observedWorkspaceIds = [...workspaceIds];
  snapshot.totalWorkspaces = candidates.length;
  publish(true);
  const capacities = new Map<string, FabricCapacity>();
  const asError = (error: unknown, code: string): DiscoveryError => ({
    code, message: error instanceof Error ? error.message : 'Fabric discovery failed.', requestId: null, retryAfterSeconds: null,
  });
  async function loadCapacities() {
    if (!candidates.some(item => item.workspace.capacityId)) {
      await report({ kind: 'lifecycle', stage: 'capacities', action: 'skipped', title: 'Capacity enrichment skipped',
        data: { message: 'No eligible workspace reported a capacity assignment. No capacity API call was required.' } });
      return;
    }
    const tokens = new Set<string>();
    let next = '';
    let capacityError: DiscoveryError | null = null;
    try {
      for (let page = 0; ; page++) {
        check();
        if (page >= 100) throw new Error('Capacity discovery reached 100 pages. Capacity details are incomplete.');
        const result = await invokePage('capacities', next, page);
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
      if (error instanceof DiscoveryAuditError) throw error;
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
    await report({ kind: 'lifecycle', stage: 'capacities', action: 'enrichment-completed', title: 'Capacity enrichment finished',
      severity: candidates.some(item => item.capacityError) ? 'warning' : 'success',
      data: { message: candidates.some(item => item.capacityError) ? 'Some assigned capacities could not be enriched. Endpoint discovery is tracked separately.'
        : 'Reported capacity assignments were enriched.', returnedCount: capacities.size } });
    publish();
  }
  async function loadDomains() {
    if (!candidates.length) {
      await report({ kind: 'lifecycle', stage: 'domains', action: 'skipped', title: 'Domain enrichment skipped',
        data: { message: 'There were no eligible workspaces. No domain API call was required.' } });
      return;
    }
    const domains = new Map<string, FabricDomain>();
    const tokens = new Set<string>();
    let next = '';
    try {
      for (let page = 0; ; page++) {
        check();
        if (page >= 100) throw new Error('Domain discovery reached 100 pages. Domain metadata is incomplete.');
        const result = await invokePage('domains', next, page);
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
      if (error instanceof DiscoveryAuditError) throw error;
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
    await report({ kind: 'lifecycle', stage: 'domains', action: 'enrichment-completed', title: 'Domain enrichment finished',
      severity: snapshot.domainError || candidates.some(item => item.domainError) ? 'warning' : 'success',
      data: { message: snapshot.domainError || candidates.some(item => item.domainError)
        ? 'Some domain metadata could not be enriched. This does not establish an endpoint discovery failure.' : 'Domain metadata enrichment finished.',
      returnedCount: domains.size } });
    publish();
  }
  async function scanWorkspace(item: WorkspaceInventory) {
    check();
    item.endpointState = 'scanning';
    publish();
    const tokens = new Set<string>();
    const endpointIds = new Set<string>();
    let excluded = 0;
    endpointTotals.set(item.workspace.id, { returned: 0, excluded: 0 });
    await report({ kind: 'lifecycle', stage: 'endpoints', action: 'workspace-started', title: `Scanning ${item.workspace.displayName}`,
      workspaceId: item.workspace.id, data: { message: 'Endpoint discovery started for this workspace.' } });
    let next = '';
    try {
      for (let page = 0; ; page++) {
        check();
        if (page >= 100) throw new Error('Endpoint discovery reached 100 pages. Results are incomplete.');
        const result = await invokePage('endpoints', next, page, item.workspace.id);
        check();
        if (result.error) { item.endpointError = result.error; item.endpointState = 'error'; break; }
        for (const endpoint of result.endpoints) {
          if (endpointIds.has(endpoint.id)) continue;
          if (endpointIds.size >= 10000) throw new Error('Workspace has more than 10,000 endpoints. Results are incomplete.');
          endpointIds.add(endpoint.id);
          coverage.endpointsReturned++;
          if (!endpoint.displayName.trim().toLowerCase().startsWith('staginglakehousefordataflows')) item.endpoints.push(endpoint);
          else { excluded++; coverage.endpointsExcluded++; }
        }
        endpointTotals.set(item.workspace.id, { returned: endpointIds.size, excluded });
        if (!result.continuationToken) { item.endpointState = 'complete'; break; }
        if (tokens.has(result.continuationToken)) throw new Error('Endpoint continuation token repeated. Results are incomplete.');
        tokens.add(result.continuationToken); next = result.continuationToken;
      }
    } catch (error) {
      if (error instanceof DiscoveryAuditError) throw error;
      check();
      item.endpointState = 'error';
      item.endpointError = asError(error, 'DiscoveryIncomplete');
    }
    item.endpoints.sort((a, b) => a.displayName.localeCompare(b.displayName));
    snapshot.scannedWorkspaces++;
    await report({ kind: 'lifecycle', stage: 'endpoints', action: 'workspace-completed', title: `${item.workspace.displayName}: ${item.endpoints.length} endpoints`,
      workspaceId: item.workspace.id, severity: item.endpointError ? 'error' : 'success',
      data: { message: item.endpointError ? discoveryError(item.endpointError).slice(0, 2000)
        : excluded && !item.endpoints.length ? 'Only excluded staging endpoints were returned; this workspace is not retained in environment inventory.'
          : !item.endpoints.length ? 'No endpoints were returned; this workspace is retained only for an explicit workspace lookup.'
            : 'Endpoint discovery completed for this workspace.',
      returnedCount: endpointIds.size, retainedCount: item.endpoints.length, excludedCount: excluded, errorCode: item.endpointError?.code ?? null } });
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
  const findings = new Map<string, { stage: 'capacities' | 'domains'; resourceId: string; error: DiscoveryError }>();
  for (const item of candidates) {
    if (item.capacityError) findings.set(`capacity/${item.workspace.capacityId}`, { stage: 'capacities', resourceId: item.workspace.capacityId || item.workspace.id, error: item.capacityError });
    if (item.domainError) findings.set(`domain/${item.workspace.domainId}`, { stage: 'domains', resourceId: item.workspace.domainId || item.workspace.id, error: item.domainError });
  }
  if (snapshot.domainError) findings.set('domain/catalog', { stage: 'domains', resourceId: 'catalog', error: snapshot.domainError });
  for (const finding of findings.values()) await report({ kind: 'finding', stage: finding.stage, action: 'metadata-finding',
    severity: 'warning', title: finding.error.code, data: { message: finding.error.message.slice(0, 2000),
      resourceId: finding.resourceId, errorCode: finding.error.code, requestId: finding.error.requestId } });
  await report({ kind: 'coverage', stage: 'run', action: 'collection-completed', title: 'Inventory collection finished',
    severity: snapshot.workspaceErrors.length ? 'warning' : 'success', data: {
      message: 'Collection finished. These unique-resource counts describe this scan, not all saved inventory. Saving is a separate step.', coverage: { ...coverage },
    } });
  return snapshot;
}
