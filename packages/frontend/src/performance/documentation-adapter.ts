import type { MigrationRecord } from '@rayfin-app/shared';
import type { DiscoveryController } from '../hooks/use-persistent-discovery';
import type { DiscoveryHistoryFilter } from '../services/discovery-store';
import type { DiscoveryEventFilter } from '../services/discovery-audit';
import { auditEvents, documents, records, runs, snapshot } from './documentation-fixtures';

export * from '../services/migration-store';
export * from '../services/discovery-store';
export * from '../services/discovery-issues';
export * from '../services/discovery-audit';

export const operationalAttempts: string[] = [];
export function getRayfinClient(): never {
  operationalAttempts.push('backend access');
  throw new Error('Documentation preview: backend access and writes are disabled.');
}
const controller: DiscoveryController = { snapshot, runs, loading: false, running: false, error: '', revision: 0,
  enqueue: async () => getRayfinClient(), reload: async () => getRayfinClient(), stop: getRayfinClient };
export function usePersistentDiscovery() { return controller; }
export async function listMigrations() { return structuredClone(records); }
export async function loadMigration(record: MigrationRecord) {
  const document = documents.get(record.id);
  if (!document || document.plan.endpointId !== record.endpointId || document.plan.workspaceId !== record.workspaceId) {
    throw new Error('Documentation preview: unknown synthetic migration record.');
  }
  return structuredClone(document);
}
export async function resolvedRegistration(recordId: string) {
  const record = records.find(record => record.id === recordId);
  const item = snapshot.workspaces.find(item => item.workspace.id === record?.workspaceId);
  const endpoint = item?.endpoints.find(endpoint => endpoint.id === record?.endpointId);
  if (!item || !endpoint) throw new Error('Documentation preview: unknown synthetic registration.');
  return { workspace: item.workspace, endpoint };
}
export async function countDiscoveryRuns() { return runs.length; }
export async function getDiscoveryRun(id: string) {
  const run = runs.find(run => run.id === id);
  if (!run) throw new Error('Documentation preview: unknown synthetic discovery run.');
  return structuredClone(run);
}
export async function listDiscoveryPage(filter: DiscoveryHistoryFilter) {
  const items = runs.filter(run => (filter.status === 'all' || filter.status === run.status)
    && (filter.scope === 'all' || filter.scope === run.scope)
    && (filter.workspaceId === 'all' || filter.workspaceId === run.workspaceId)
    && (!filter.query || `${run.target} ${run.message} ${run.id}`.toLowerCase().includes(filter.query.toLowerCase()))
    && (!filter.from || run.queuedAt.slice(0, 10) >= filter.from)
    && (!filter.to || run.queuedAt.slice(0, 10) <= filter.to)
    && filter.archive !== 'archived');
  return { items: structuredClone(items), hasNextPage: false, endCursor: undefined };
}
export async function loadIssueSummary() { return { unreviewed: 0, unresolved: 0 }; }
export async function listIssuePage() { return { items: [], hasNextPage: false, endCursor: undefined }; }
export async function loadDiscoveryAuditOverview(runId: string) { return auditEvents(runId); }
export async function listDiscoveryEventPage(filter: DiscoveryEventFilter) {
  const items = auditEvents(filter.runId).filter(event => (filter.view === 'all' || filter.view === 'overview'
    || filter.view === 'activity' && ['lifecycle', 'coverage', 'finding'].includes(event.kind))
    && (!filter.stage || filter.stage === 'all' || filter.stage === event.stage)
    && (!filter.query || `${event.title} ${event.details.message}`.toLowerCase().includes(filter.query.toLowerCase())));
  return { items, hasNextPage: false, endCursor: undefined };
}
