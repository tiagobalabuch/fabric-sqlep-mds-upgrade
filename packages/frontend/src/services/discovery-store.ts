import type { DiscoveryError, DiscoveryRun, FabricEndpoint, FabricWorkspace, InventoryWorkspace, MigrationRecord, FabricDomain } from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import { isGuid } from '@/lib/migration';
import { collectPages, contentHash, readSnapshot, readSnapshots, stableId, writeSnapshot } from './evidence-blobs';
import type { DiscoverySnapshot, WorkspaceInventory } from './fabric-discovery';
import type { FilterInput } from '@microsoft/rayfin-data';
import { listMigrations } from './migration-store';
import { inventoryEndpointWorkspaces } from '@/lib/inventory';
import { discoveryInventoryChanges } from '@/lib/discovery-changes';
import { recordDiscoveryEvent } from './discovery-audit';

const runFields = ['id', 'scope', 'target', 'registrationId', 'workspaceId', 'resolvedEndpointId', 'status', 'queuedAt', 'startedAt', 'finishedAt',
  'message', 'scannedWorkspaces', 'totalWorkspaces', 'workspaceCount', 'endpointCount', 'workspaceFailures', 'added', 'changed', 'unchanged', 'archivedAt',
  'snapshotId', 'chunkCount', 'owner_id'] as const;
const inventoryFields = ['id', 'workspaceId', 'snapshotId', 'chunkCount', 'contentHash', 'firstRunId', 'lastRunId',
  'firstSeenAt', 'lastSeenAt', 'changedAt', 'endpointCount', 'owner_id'] as const;

export function dateText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  throw new Error('Saved discovery contains an invalid timestamp.');
}

function normalizeRun(run: DiscoveryRun): DiscoveryRun {
  return { ...run, queuedAt: dateText(run.queuedAt), startedAt: dateText(run.startedAt), finishedAt: dateText(run.finishedAt),
    archivedAt: run.archivedAt ? dateText(run.archivedAt) : null };
}

export interface DiscoveryHistoryFilter {
  status: string; scope: string; workspaceId: string; query: string; from: string; to: string; archive: 'current' | 'archived' | 'all';
}
export const initialHistoryFilter: DiscoveryHistoryFilter = { status: 'all', scope: 'all', workspaceId: 'all', query: '', from: '', to: '', archive: 'current' };

export async function getDiscoveryRun(id: string): Promise<DiscoveryRun | undefined> {
  const client = await getRayfinClient();
  const result = await client.data.DiscoveryRun.select([...runFields]).where({ id: { eq: id } }).first(1).executePaginated();
  return result.items[0] ? normalizeRun(result.items[0]) : undefined;
}

export async function listDiscoveryPage(filter: DiscoveryHistoryFilter, cursor?: string) {
  const conditions: FilterInput<DiscoveryRun>[] = [];
  if (filter.status !== 'all') conditions.push({ status: { eq: filter.status } });
  if (filter.scope !== 'all') conditions.push({ scope: { eq: filter.scope } });
  if (filter.workspaceId !== 'all') conditions.push({ workspaceId: { eq: filter.workspaceId } });
  if (filter.query.trim()) conditions.push({ or: [{ target: { contains: filter.query.trim() } }, { message: { contains: filter.query.trim() } },
    ...(isGuid(filter.query.trim()) ? [{ id: { eq: filter.query.trim() } }] : [])] });
  if (filter.from && filter.to && filter.from > filter.to) throw new Error('The through date must not be before the from date.');
  if (filter.from) conditions.push({ queuedAt: { gte: new Date(`${filter.from}T00:00:00Z`).toISOString() } });
  if (filter.to) conditions.push({ queuedAt: { lt: new Date(Date.parse(`${filter.to}T00:00:00Z`) + 86400000).toISOString() } });
  if (filter.archive !== 'all') conditions.push({ archivedAt: { isNull: filter.archive === 'current' } });
  const client = await getRayfinClient();
  let query = client.data.DiscoveryRun.select([...runFields]).where({ and: conditions }).orderBy({ queuedAt: 'desc', id: 'desc' }).first(10);
  if (cursor) query = query.after(cursor);
  const result = await query.executePaginated();
  if (result.hasNextPage && (!result.endCursor || result.endCursor === cursor)) throw new Error('Discovery history returned an incomplete pagination reference.');
  return { ...result, items: result.items.map(normalizeRun) };
}

export async function countDiscoveryRuns() {
  const client = await getRayfinClient();
  const rows = await client.data.DiscoveryRun.aggregate({ runs: { count: 'endpointCount' } }).execute();
  const count = rows[0]?.aggregations.runs;
  if (rows.length !== 1 || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
    throw new Error('Discovery history did not return a valid total count.');
  }
  return count;
}

export async function archiveDiscoveryRun(id: string, archive: boolean) {
  const run = await getDiscoveryRun(id);
  if (!run) throw new Error('This discovery run is not available.');
  if (['Queued', 'Running'].includes(run.status)) throw new Error('Active discovery runs cannot be archived.');
  const saved = await updateDiscovery(run, { archivedAt: archive ? new Date().toISOString() : null });
  await recordDiscoveryEvent(id, { kind: 'lifecycle', stage: 'run', action: archive ? 'archived' : 'restored',
    title: archive ? 'Run archived' : 'Run restored', data: { message: archive ? 'The run was hidden from current history. Its evidence was retained.' : 'The run was restored to current history.' } });
  return saved;
}

async function matchingRuns(filter: FilterInput<DiscoveryRun>, limit?: number) {
  const client = await getRayfinClient();
  const load = (cursor?: string) => {
    let query = client.data.DiscoveryRun.select([...runFields]).where(filter).orderBy({ queuedAt: 'desc', id: 'desc' }).first(limit ?? 100);
    if (cursor) query = query.after(cursor);
    return query.executePaginated();
  };
  return (limit ? (await load()).items : await collectPages(load)).map(normalizeRun);
}

export async function listDiscoveryContext(): Promise<DiscoveryRun[]> {
  const client = await getRayfinClient();
  const [active, recent, latest, rows, registrations] = await Promise.all([
    matchingRuns({ status: { in: ['Queued', 'Running'] } }),
    matchingRuns({}, 10),
    matchingRuns({ snapshotId: { isNull: false } }, 1),
    inventoryRows(),
    collectPages(cursor => {
      let query = client.data.MigrationRecord.select(['id']).orderBy({ id: 'asc' }).first(100);
      if (cursor) query = query.after(cursor);
      return query.executePaginated();
    }),
  ]);
  const references = await mapConcurrent(registrations, async record => (await matchingRuns({ registrationId: { eq: record.id } }, 1))[0]);
  const sourceIds = [...new Set(rows.map(row => row.lastRunId))];
  const sources: DiscoveryRun[] = [];
  for (let offset = 0; offset < sourceIds.length; offset += 100) sources.push(...await matchingRuns({ id: { in: sourceIds.slice(offset, offset + 100) } }));
  let lastFull: DiscoveryRun | undefined;
  let cursor: string | undefined;
  for (let page = 0; page < 1000; page++) {
    let query = client.data.DiscoveryRun.select([...runFields]).where({ scope: { eq: 'environment' },
      status: { in: ['Completed', 'Partial'] }, workspaceFailures: { eq: 0 } }).orderBy({ queuedAt: 'desc', id: 'desc' }).first(20);
    if (cursor) query = query.after(cursor);
    const result = await query.executePaginated();
    lastFull = result.items.find(run => run.finishedAt && run.scannedWorkspaces === run.totalWorkspaces);
    if (lastFull || !result.hasNextPage) break;
    if (!result.endCursor || result.endCursor === cursor) throw new Error('Discovery context pagination is incomplete.');
    cursor = result.endCursor;
    if (page === 999) throw new Error('Discovery context exceeded the supported search size.');
  }
  return [...new Map([...active, ...recent, ...latest, ...sources, ...references.filter((run): run is DiscoveryRun => Boolean(run)),
    ...(lastFull ? [normalizeRun(lastFull)] : [])].map(run => [run.id, run])).values()]
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt) || b.id.localeCompare(a.id));
}

async function identity() {
  const client = await getRayfinClient();
  const session = client.auth.getSession();
  if (!session.isAuthenticated || !session.user) throw new Error('Sign in before saving discovery.');
  return { client, owner_id: session.user.id };
}

export async function listDiscoveryRuns(): Promise<DiscoveryRun[]> {
  const client = await getRayfinClient();
  return (await collectPages(cursor => {
    let query = client.data.DiscoveryRun.select([...runFields]).orderBy({ queuedAt: 'asc' }).first(100);
    if (cursor) query = query.after(cursor);
    return query.executePaginated();
  })).map(normalizeRun).sort((a, b) => b.queuedAt.localeCompare(a.queuedAt) || b.finishedAt.localeCompare(a.finishedAt) || b.id.localeCompare(a.id));
}

async function inventoryRows(): Promise<InventoryWorkspace[]> {
  const client = await getRayfinClient();
  const rows = await collectPages(cursor => {
    let query = client.data.InventoryWorkspace.select([...inventoryFields]).orderBy({ id: 'asc' }).first(100);
    if (cursor) query = query.after(cursor);
    return query.executePaginated();
  });
  return rows.map(row => ({ ...row, firstSeenAt: dateText(row.firstSeenAt), lastSeenAt: dateText(row.lastSeenAt), changedAt: dateText(row.changedAt) }));
}

function latestInventoryRows(rows: InventoryWorkspace[]): InventoryWorkspace[] {
  const grouped = new Map<string, InventoryWorkspace[]>();
  for (const row of rows) {
    const key = row.workspaceId.toLowerCase();
    const group = grouped.get(key) ?? [];
    group.push(row);
    grouped.set(key, group);
  }
  return [...grouped.values()].map(group => {
    group.sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt) || a.id.localeCompare(b.id));
    const first = [...group].sort((a, b) => Date.parse(a.firstSeenAt) - Date.parse(b.firstSeenAt) || a.id.localeCompare(b.id))[0];
    return { ...group[0], firstSeenAt: first.firstSeenAt, firstRunId: first.firstRunId };
  });
}

export async function queueDiscovery(record?: MigrationRecord, retryOf?: string): Promise<DiscoveryRun> {
  const { client, owner_id } = await identity();
  const scope = record ? record.kind === 'workspace' ? 'workspace' : 'endpoint' : 'environment';
  const target = record ? (scope === 'workspace' ? record.workspaceId : record.endpointId) || record.name : '';
  const active = (await matchingRuns({ status: { in: ['Queued', 'Running'] } })).find(run => ['Queued', 'Running'].includes(run.status)
    && run.scope === scope && run.target === target && run.registrationId === (record?.id ?? null));
  if (active) return active;
  const run: DiscoveryRun = {
    id: crypto.randomUUID(), scope, target, registrationId: record?.id ?? null, workspaceId: record?.workspaceId ?? null, resolvedEndpointId: null,
    status: 'Queued', queuedAt: new Date().toISOString(), startedAt: '', finishedAt: '', message: '',
    scannedWorkspaces: 0, totalWorkspaces: 0, workspaceCount: 0, endpointCount: 0, workspaceFailures: 0,
    added: 0, changed: 0, unchanged: 0, snapshotId: null, chunkCount: 0, owner_id,
  };
  const saved = normalizeRun(await client.data.DiscoveryRun.create(run));
  await recordDiscoveryEvent(saved.id, { key: 'queued', kind: 'lifecycle', stage: 'run', action: 'queued', title: 'Discovery queued',
    data: { message: retryOf ? `A new discovery run was requested to repeat run ${retryOf}.` : 'Discovery was queued by the signed-in user.',
      ...(retryOf ? { resourceId: retryOf } : {}) } });
  if (retryOf) await recordDiscoveryEvent(retryOf, { key: `retry/${saved.id}`, kind: 'lifecycle', stage: 'run', action: 'retry-requested',
    title: 'Discovery requested again', correlationId: saved.id, data: { message: `New run ${saved.id} was queued. The original run and evidence were retained.`, resourceId: saved.id } });
  return saved;
}

export async function updateDiscovery(run: DiscoveryRun, patch: Partial<DiscoveryRun>) {
  const client = await getRayfinClient();
  const updated = await client.data.DiscoveryRun.update({ id: run.id }, patch);
  return normalizeRun({ ...run, ...updated });
}

function parseWorkspace(text: string): WorkspaceInventory {
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || !('workspace' in value) || !value.workspace
    || typeof value.workspace !== 'object' || !('id' in value.workspace) || typeof value.workspace.id !== 'string'
    || !('displayName' in value.workspace) || typeof value.workspace.displayName !== 'string'
    || !('endpoints' in value) || !Array.isArray(value.endpoints)
    || !value.endpoints.every(endpoint => endpoint && typeof endpoint.id === 'string' && typeof endpoint.displayName === 'string')
    || !('endpointState' in value) || !['pending', 'scanning', 'complete', 'error'].includes(String(value.endpointState))
    || !('capacity' in value) || !('capacityError' in value) || !('endpointError' in value)) {
    throw new Error('Saved workspace inventory is invalid. Investigate the stored discovery version.');
  }
  if (('domainId' in value.workspace && value.workspace.domainId !== undefined && value.workspace.domainId !== null
      && (typeof value.workspace.domainId !== 'string' || !isGuid(value.workspace.domainId)))
    || ('domain' in value && value.domain !== null && !validDomain(value.domain))
    || ('domainPath' in value && (!Array.isArray(value.domainPath) || value.domainPath.length > 64 || !value.domainPath.every(validDomain)))
    || ('domainError' in value && !validDomainError(value.domainError))) {
    throw new Error('Saved domain metadata is invalid. Rediscover or investigate the stored discovery version.');
  }
  if ('domain' in value && validDomain(value.domain)
    && (!('domainId' in value.workspace) || value.domain.id !== value.workspace.domainId)) {
    throw new Error('Saved domain metadata belongs to a different workspace assignment.');
  }
  if ('domainPath' in value && Array.isArray(value.domainPath) && value.domainPath.length) {
    const path = value.domainPath.filter(validDomain);
    if (!('domain' in value) || !validDomain(value.domain) || path.at(-1)?.id !== value.domain.id
      || new Set(path.map(domain => domain.id)).size !== path.length
      || (!('domainError' in value && value.domainError) && path[0].parentDomainId !== null)
      || path.some((domain, i) => i > 0 && domain.parentDomainId !== path[i - 1].id)) {
      throw new Error('Saved domain hierarchy is inconsistent with its workspace assignment.');
    }
  }
  return value as WorkspaceInventory;
}

function validDomain(value: unknown): value is FabricDomain {
  return Boolean(value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && isGuid(value.id)
    && 'displayName' in value && typeof value.displayName === 'string' && value.displayName.trim()
    && 'description' in value && typeof value.description === 'string'
    && 'parentDomainId' in value && (value.parentDomainId === null || typeof value.parentDomainId === 'string' && isGuid(value.parentDomainId)));
}
function validDomainError(value: unknown): value is DiscoveryError | null {
  return value === null || Boolean(value && typeof value === 'object'
    && 'code' in value && typeof value.code === 'string' && 'message' in value && typeof value.message === 'string'
    && 'requestId' in value && (value.requestId === null || typeof value.requestId === 'string')
    && 'retryAfterSeconds' in value && (value.retryAfterSeconds === null || typeof value.retryAfterSeconds === 'number'));
}

async function loadWorkspace(row: InventoryWorkspace, saved?: Map<string, string>) {
  const text = saved ? saved.get(row.id) : await readSnapshot(row.id, row.snapshotId, row.chunkCount);
  if (text === undefined) throw new Error('Saved workspace content is missing.');
  if (await contentHash(text) !== row.contentHash) throw new Error('Saved inventory version failed its content check.');
  const item = parseWorkspace(text);
  if (item.workspace.id !== row.workspaceId) throw new Error('Saved inventory belongs to a different workspace.');
  if (item.endpoints.some(endpoint => endpoint.workspaceId !== item.workspace.id)) throw new Error('Saved endpoints belong to a different workspace.');
  return item;
}

async function mapConcurrent<T, U>(values: T[], action: (value: T) => Promise<U>): Promise<U[]> {
  const output: U[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, values.length) }, async () => {
    while (next < values.length) {
      const index = next++;
      output[index] = await action(values[index]);
    }
  }));
  return output;
}

export async function loadDiscoveryInventory(runs: DiscoveryRun[]): Promise<DiscoverySnapshot | undefined> {
  const rows = latestInventoryRows(await inventoryRows());
  const latest = runs.find(run => run.finishedAt && run.snapshotId);
  const lastFull = runs.find(run => run.scope === 'environment' && ['Completed', 'Partial'].includes(run.status)
    && run.finishedAt && run.scannedWorkspaces === run.totalWorkspaces && run.workspaceFailures === 0);
  if (!rows.length && !latest) return undefined;
  const saved = await readSnapshots(rows);
  const workspaces = await mapConcurrent(rows, async row => ({
    ...await loadWorkspace(row, saved),
    observation: { runId: row.lastRunId, firstSeenAt: row.firstSeenAt, lastSeenAt: row.lastSeenAt, changedAt: row.changedAt,
      notSeenInLatestFullScan: Boolean(lastFull && row.lastSeenAt < lastFull.startedAt) },
  }));
  workspaces.sort((a, b) => a.workspace.displayName.localeCompare(b.workspace.displayName));
  let workspaceErrors: DiscoverySnapshot['workspaceErrors'] = [];
  let domains: FabricDomain[] | undefined;
  let domainError: DiscoveryError | null | undefined;
  if (latest?.snapshotId) {
    const manifest: unknown = JSON.parse(await readSnapshot(latest.id, latest.snapshotId, latest.chunkCount));
    if (!manifest || typeof manifest !== 'object' || !('workspaceErrors' in manifest) || !Array.isArray(manifest.workspaceErrors)) {
      throw new Error('Saved discovery history is incomplete.');
    }
    workspaceErrors = manifest.workspaceErrors;
    if ('domains' in manifest) {
      if (!Array.isArray(manifest.domains) || !manifest.domains.every(validDomain)) throw new Error('Saved domain catalog is invalid.');
      domains = manifest.domains;
    }
    if ('domainError' in manifest) {
      if (!validDomainError(manifest.domainError)) throw new Error('Saved domain discovery error is invalid.');
      domainError = manifest.domainError;
    }
  }
  return { startedAt: latest?.startedAt || rows[0].firstSeenAt, completedAt: latest?.finishedAt ?? null, workspaces,
    scannedWorkspaces: latest?.scannedWorkspaces ?? 0, totalWorkspaces: latest?.totalWorkspaces ?? 0, workspaceErrors, domains, domainError };
}

export function resolveRegistration(run: DiscoveryRun, snapshot: DiscoverySnapshot) {
  if (run.scope === 'environment') return { status: 'Completed', message: '', match: undefined };
  const needle = run.target.trim().toLowerCase();
  const matches = snapshot.workspaces.flatMap<{ workspace: FabricWorkspace; endpoint: FabricEndpoint | undefined }>(item => {
    if (run.scope === 'workspace') return [item.workspace.id, item.workspace.displayName].some(value => value.toLowerCase() === needle)
      ? [{ workspace: item.workspace, endpoint: undefined }] : [];
    return item.endpoints.filter(endpoint => [endpoint.id, endpoint.displayName].some(value => value.toLowerCase() === needle))
      .map(endpoint => ({ workspace: item.workspace, endpoint }));
  });
  if (matches.length > 1) return { status: 'Needs selection', message: `${matches.length} exact matches. Add the Fabric ID (and parent workspace ID for an endpoint) to the registration, then save to resolve it. No identity was guessed.`, match: undefined };
  if (run.scope === 'endpoint' && !isGuid(run.target) && (!snapshot.completedAt || snapshot.workspaceErrors.length)) {
    return { status: 'Incomplete lookup', message: 'Name lookup could not establish uniqueness because some workspace scans were incomplete. Supply the endpoint ID or resolve the scan errors and retry. No identity was guessed.', match: undefined };
  }
  if (!matches.length) return { status: 'Not found', message: 'No matching accessible item was returned. Verify the name/ID and app-owner permissions, then retry. Excluded personal/staging items are not inventoried.', match: undefined };
  return { status: 'Completed', message: `Resolved ${matches[0].workspace.displayName}${matches[0].endpoint ? ` / ${matches[0].endpoint.displayName}` : ''}.`, match: matches[0] };
}

export async function persistDiscovery(run: DiscoveryRun, snapshot: DiscoverySnapshot, stopped = false): Promise<DiscoveryRun> {
  const { client, owner_id } = await identity();
  const rows = await inventoryRows();
  const existing = new Map(latestInventoryRows(rows).map(row => [row.workspaceId.toLowerCase(), row]));
  const observedSources = [...snapshot.workspaces, ...(snapshot.checkedWorkspaceResults ?? [])];
  const relevantIds = new Set(observedSources.map(source => source.workspace.id.toLowerCase()));
  const previousSnapshots = await readSnapshots([...existing.values()].filter(row => relevantIds.has(row.workspaceId.toLowerCase())));
  const observedAt = new Date().toISOString();
  await recordDiscoveryEvent(run.id, { kind: 'lifecycle', stage: 'inventory', action: 'saving-started',
    title: 'Saving collected inventory', data: { message: 'Publishing snapshot chunks and inventory headers. Collection completion alone does not establish a successful save.' } });
  let added = 0; let changed = 0; let unchanged = 0;
  const versions = await mapConcurrent(snapshot.workspaces, async source => {
    const previous = existing.get(source.workspace.id.toLowerCase());
    const prior = previous ? await loadWorkspace(previous, previousSnapshots) : undefined;
    let item = source;
    if (prior && source.endpointState !== 'complete') {
      item = { ...source, endpoints: [...new Map([...prior.endpoints, ...source.endpoints].map(endpoint => [endpoint.id, endpoint])).values()] };
    }
    const data = { ...item };
    delete data.observation;
    const text = JSON.stringify(data);
    const hash = await contentHash(text);
    const id = await stableId(`workspace/${item.workspace.id.toLowerCase()}`);
    const version = await stableId(`${id}/${hash}`);
    const chunkCount = previous?.id === id && previous.snapshotId === version
      ? previous.chunkCount : await writeSnapshot(id, version, text, owner_id);
    const header: InventoryWorkspace = { id, workspaceId: item.workspace.id, snapshotId: version, chunkCount, contentHash: hash,
      firstRunId: previous?.firstRunId ?? run.id, lastRunId: run.id, firstSeenAt: previous?.firstSeenAt ?? observedAt,
      lastSeenAt: observedAt, changedAt: previous?.contentHash === hash ? previous.changedAt : observedAt,
      endpointCount: item.endpoints.length, owner_id };
    if (rows.some(row => row.id === id)) await client.data.InventoryWorkspace.update({ id }, header);
    else await client.data.InventoryWorkspace.create(header);
    await mapConcurrent(discoveryInventoryChanges(prior, source), async data => recordDiscoveryEvent(run.id, {
      key: `change/${id}/${hash}/${data.resourceId}/${data.change}`, kind: 'change', stage: 'inventory', action: data.change,
      title: `${data.resourceKind === 'workspace' ? 'Workspace' : 'Endpoint'} ${data.change}: ${data.resourceName}`,
      workspaceId: item.workspace.id, severity: data.change === 'not-observed' || data.change === 'retained' ? 'warning' : 'info', data,
    }));
    if (!previous || previous.firstRunId === run.id) added++; else if (previous.contentHash === hash) unchanged++; else changed++;
    return { workspaceId: item.workspace.id, snapshotId: version, previousHash: previous?.contentHash ?? null, contentHash: hash };
  });
  const resolution = resolveRegistration(run, snapshot);
  const incomplete = !snapshot.completedAt || snapshot.workspaceErrors.length > 0 || Boolean(snapshot.domainError)
    || snapshot.workspaces.some(item => item.endpointState !== 'complete' || item.capacityError || item.domainError);
  const status = stopped ? 'Cancelled' : resolution.status !== 'Completed' ? resolution.status : incomplete ? 'Partial' : 'Completed';
  const capacityErrors = new Map<string, { capacityId: string | null; error: DiscoveryError; workspaceIds: string[] }>();
  for (const item of snapshot.workspaces) {
    if (!item.capacityError) continue;
    const key = item.workspace.capacityId ?? '';
    const group = capacityErrors.get(key);
    if (group) group.workspaceIds.push(item.workspace.id);
    else capacityErrors.set(key, { capacityId: item.workspace.capacityId, error: item.capacityError, workspaceIds: [item.workspace.id] });
  }
  const manifest = JSON.stringify({ runId: run.id, scope: run.scope, target: run.target, versions,
    coverage: snapshot.coverage,
    domains: snapshot.domains ?? [], domainError: snapshot.domainError ?? null,
    workspaceErrors: snapshot.workspaceErrors, capacityErrors: [...capacityErrors.values()], resolution: resolution.match ? {
      workspaceId: resolution.match.workspace.id, endpointId: resolution.match.endpoint?.id ?? null,
    } : null, status });
  const version = await stableId(`${run.id}/${await contentHash(manifest)}`);
  const chunkCount = await writeSnapshot(run.id, version, manifest, owner_id);
  const publishedIds = new Set(snapshot.workspaces.map(source => source.workspace.id.toLowerCase()));
  for (const source of snapshot.checkedWorkspaceResults ?? []) {
    if (publishedIds.has(source.workspace.id.toLowerCase())) continue;
    const previous = existing.get(source.workspace.id.toLowerCase());
    if (!previous) continue;
    const prior = await loadWorkspace(previous, previousSnapshots);
    for (const data of discoveryInventoryChanges(prior, source).filter(change => ['not-observed', 'retained'].includes(change.change))) {
      await recordDiscoveryEvent(run.id, { key: `excluded-workspace/${source.workspace.id}/${data.resourceId}/${data.change}`,
        kind: 'change', stage: 'inventory', action: data.change, title: `Endpoint ${data.change}: ${data.resourceName}`,
        workspaceId: source.workspace.id, severity: 'warning',
        data: { ...data, message: `${data.message} This workspace was excluded from the new inventory publication; its previous saved inventory was retained.` } });
    }
  }
  if (run.scope === 'environment' && snapshot.completedAt && snapshot.observedWorkspaceIds && !snapshot.workspaceErrors.length
    && snapshot.scannedWorkspaces === snapshot.totalWorkspaces) {
    const observed = new Set(snapshot.observedWorkspaceIds.map(id => id.toLowerCase()));
    for (const previous of existing.values()) if (!observed.has(previous.workspaceId.toLowerCase())) {
      await recordDiscoveryEvent(run.id, { key: `workspace-not-observed/${previous.workspaceId}`, kind: 'change', stage: 'inventory',
        action: 'not-observed', title: 'Workspace not observed', workspaceId: previous.workspaceId, severity: 'warning',
        data: { message: 'Not returned by the completed workspace listing. Previous inventory was retained; deletion of the Fabric resource was not inferred.',
          resourceKind: 'workspace', resourceId: previous.workspaceId, change: 'not-observed' } });
    }
  }
  await recordDiscoveryEvent(run.id, { kind: 'lifecycle', stage: 'inventory', action: 'inventory-saved',
    title: 'Collected inventory saved', severity: 'success',
    data: { message: 'Snapshot chunks, inventory headers, and the run manifest are durable. Run completion is recorded separately.', retainedCount: snapshot.workspaces.length } });
  const saved = await updateDiscovery(run, { status, finishedAt: observedAt, snapshotId: version, chunkCount,
    workspaceId: resolution.match?.workspace.id ?? run.workspaceId, resolvedEndpointId: resolution.match?.endpoint?.id ?? null,
    scannedWorkspaces: snapshot.scannedWorkspaces, totalWorkspaces: snapshot.totalWorkspaces,
    workspaceCount: snapshot.workspaces.length, endpointCount: snapshot.workspaces.reduce((sum, item) => sum + item.endpoints.length, 0),
    workspaceFailures: snapshot.workspaceErrors.length,
    added, changed, unchanged, message: stopped ? 'Stopped by user. Saved observations are incomplete.' :
      `${resolution.message} ${incomplete ? `${snapshot.workspaceErrors.length} workspace failures; ${capacityErrors.size} capacity issues; ${snapshot.domainError || snapshot.workspaces.some(item => item.domainError) ? 'domain metadata unavailable' : 'no domain lookup errors'}. Some observations are incomplete. Previous inventory was retained.` : ''}`.trim() });
  await recordDiscoveryEvent(run.id, { kind: 'lifecycle', stage: 'run', action: 'finished', title: `Discovery ${status.toLowerCase()}`,
    severity: status === 'Completed' ? 'success' : 'warning',
    data: { message: stopped ? 'Stopped by the user. Saved observations are incomplete.' : `${status}. Inventory persistence completed; API and enrichment outcomes remain available separately.` } });
  return saved;
}

export async function resolvedRegistration(recordId: string, runs: DiscoveryRun[]) {
  const run = runs.find(item => item.registrationId === recordId);
  if (!run?.snapshotId || !['Completed', 'Partial'].includes(run.status)) return undefined;
  if (!run.workspaceId || (run.scope === 'endpoint' && !run.resolvedEndpointId)) return undefined;
  const row = latestInventoryRows(await inventoryRows()).find(item => item.workspaceId === run.workspaceId);
  if (!row) throw new Error('Resolved workspace inventory is missing.');
  const item = await loadWorkspace(row);
  const endpoint = item.endpoints.find(endpoint => endpoint.id === run.resolvedEndpointId);
  if (run.resolvedEndpointId && !endpoint) throw new Error('Resolved endpoint was not present in the latest saved workspace inventory.');
  return { workspace: item.workspace, endpoint };
}

export interface InventoryRemovalTarget {
  kind: 'workspace' | 'endpoint';
  name: string;
  workspaceId: string;
  endpointId?: string;
  recordId?: string;
  cleanupRecordIds?: string[];
}

export class InventoryRemovalError extends Error {
  constructor(cause: unknown, readonly target: InventoryRemovalTarget) {
    super(`App inventory removal was interrupted. ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = 'InventoryRemovalError';
  }
}

export async function removeInventoryItem(target: InventoryRemovalTarget): Promise<void> {
  const remove = () => removeSavedInventoryItem(target);
  return navigator.locks ? navigator.locks.request('syncshift-discovery', { ifAvailable: true }, lock => {
    if (!lock) throw new Error('Wait for queued or running discovery to finish before removing an item.');
    return remove();
  }) : remove();
}

async function removeSavedInventoryItem(target: InventoryRemovalTarget): Promise<void> {
  if ((target.workspaceId && !isGuid(target.workspaceId)) || (target.endpointId && !isGuid(target.endpointId))
    || (!target.recordId && (target.kind === 'workspace' ? !target.workspaceId : !target.workspaceId || !target.endpointId))) {
    throw new Error('A saved registration or exact Fabric identifiers are required to remove an item.');
  }
  const { client, owner_id } = await identity();
  if ((await matchingRuns({ status: { in: ['Queued', 'Running'] } }, 1)).length) {
    throw new Error('Wait for queued or running discovery to finish before removing an item.');
  }
  const [records, rows, runs] = await Promise.all([listMigrations(), inventoryRows(), listDiscoveryContext()]);
  const latest = new Map<string, DiscoveryRun>();
  for (const run of runs) if (run.registrationId && !latest.has(run.registrationId)) latest.set(run.registrationId, run);
  const endpointWorkspaces = records.some(record => record.kind !== 'workspace' && record.endpointId && !record.workspaceId)
    ? inventoryEndpointWorkspaces(await Promise.all(rows.map(row => loadWorkspace(row)))) : new Map<string, string | null>();
  const same = (left: string | null | undefined, right: string | undefined) => Boolean(left && right && left.toLowerCase() === right.toLowerCase());
  const requestedIds = new Set([...(target.recordId ? [target.recordId] : []), ...(target.cleanupRecordIds ?? [])]);
  const removed = records.filter(record => {
    if (requestedIds.has(record.id)) return true;
    const run = latest.get(record.id);
    const resolved = run && ['Completed', 'Partial'].includes(run.status) ? run : undefined;
    const workspaceId = record.workspaceId || resolved?.workspaceId
      || (record.kind !== 'workspace' && record.endpointId ? endpointWorkspaces.get(record.endpointId) : undefined);
    return same(workspaceId, target.workspaceId) && (target.kind === 'workspace'
      || record.kind !== 'workspace' && same(record.endpointId || resolved?.resolvedEndpointId, target.endpointId));
  });
  const ids = [...new Set([...removed.map(record => record.id), ...requestedIds])];
  const chunks: { id: string }[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    chunks.push(...await collectPages(cursor => {
      let query = client.data.EvidenceChunk.select(['id']).where({ recordId: { in: ids.slice(offset, offset + 100) } })
        .orderBy({ id: 'asc' }).first(100);
      if (cursor) query = query.after(cursor);
      return query.executePaginated();
    }));
  }
  const workspace = rows.find(row => same(row.workspaceId, target.workspaceId));
  const item = workspace && target.kind === 'endpoint' ? await loadWorkspace(workspace) : undefined;
  try {
    if (workspace && target.kind === 'workspace') {
      await client.data.InventoryWorkspace.delete({ id: workspace.id });
    } else if (workspace && item && item.endpoints.some(endpoint => same(endpoint.id, target.endpointId))) {
      const updated: WorkspaceInventory = { ...item, endpoints: item.endpoints.filter(endpoint => !same(endpoint.id, target.endpointId)),
        endpointState: 'error', endpointError: { code: 'AppInventoryRemoval',
          message: 'An endpoint was removed from this app inventory. Run Discovery to refresh the list. Fabric resources were not changed.',
          requestId: null, retryAfterSeconds: null } };
      const text = JSON.stringify(updated);
      const hash = await contentHash(text);
      const version = await stableId(`${workspace.id}/${hash}`);
      const chunkCount = await writeSnapshot(workspace.id, version, text, owner_id);
      await client.data.InventoryWorkspace.update({ id: workspace.id }, {
        snapshotId: version, chunkCount, contentHash: hash, endpointCount: updated.endpoints.length,
        changedAt: new Date().toISOString(),
      });
    }
    for (const record of removed) await client.data.MigrationRecord.delete({ id: record.id });
    for (const chunk of chunks) await client.data.EvidenceChunk.delete({ id: chunk.id });
  } catch (cause) {
    throw new InventoryRemovalError(cause, { ...target, cleanupRecordIds: ids });
  }
}

export async function discoveryManifest(run: DiscoveryRun) {
  if (!run.snapshotId) throw new Error('This discovery has no completed observation manifest yet.');
  return readSnapshot(run.id, run.snapshotId, run.chunkCount);
}
