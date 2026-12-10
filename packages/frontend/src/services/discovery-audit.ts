import {
  parseDiscoveryAuditData, stableId, type DiscoveryAuditData, type DiscoveryEvent, type DiscoveryEventKind,
  type DiscoveryRun, type DiscoverySeverity, type DiscoveryStage,
} from '@rayfin-app/shared';
import type { FilterInput } from '@microsoft/rayfin-data';
import { getRayfinClient } from '@/lib/rayfin-client';
import { collectPages } from './evidence-blobs';

const fields = ['id', 'runId', 'correlationId', 'kind', 'stage', 'action', 'at', 'severity', 'title', 'workspaceId', 'data', 'owner_id'] as const;
export class DiscoveryAuditError extends Error {}
export interface DiscoveryEventDraft {
  key?: string;
  correlationId?: string;
  kind: DiscoveryEventKind;
  stage: DiscoveryStage;
  action: string;
  title: string;
  severity?: DiscoverySeverity;
  workspaceId?: string | null;
  data: DiscoveryAuditData;
}
export interface DiscoveryAuditWriter {
  runId: string;
  record(event: DiscoveryEventDraft): Promise<void>;
}
export function discoveryAuditWriter(runId: string): DiscoveryAuditWriter {
  return { runId, record: event => recordDiscoveryEvent(runId, event) };
}
export async function recordDiscoveryEvent(runId: string, draft: DiscoveryEventDraft): Promise<void> {
  const client = await getRayfinClient();
  const session = client.auth.getSession();
  if (!session.isAuthenticated || !session.user) throw new DiscoveryAuditError('Sign in before saving discovery activity.');
  const data = JSON.stringify(draft.data);
  parseDiscoveryAuditData(data);
  if (data.length > 4000) throw new DiscoveryAuditError('Discovery audit details exceed 4,000 characters. The audit was not saved.');
  const id = draft.key ? await stableId(`discovery-event/${runId}/${draft.key}`) : crypto.randomUUID();
  const row: DiscoveryEvent = {
    id, runId, correlationId: draft.correlationId ?? runId, kind: draft.kind, stage: draft.stage,
    action: draft.action, at: new Date().toISOString(), severity: draft.severity ?? 'info', title: draft.title.slice(0, 200),
    workspaceId: draft.workspaceId ?? null, data, owner_id: session.user.id,
  };
  try {
    if (draft.key) {
      const saved = (await client.data.DiscoveryEvent.select([...fields]).where({ id: { eq: id } }).first(1).executePaginated()).items[0];
      if (saved) {
        if (saved.data !== data || saved.action !== row.action || saved.kind !== row.kind || saved.stage !== row.stage || saved.workspaceId !== row.workspaceId) {
          throw new DiscoveryAuditError('A discovery audit key was reused with different evidence. Investigate before retrying.');
        }
        return;
      }
    }
    await client.data.DiscoveryEvent.create(row);
  } catch (cause) {
    if (cause instanceof DiscoveryAuditError) throw cause;
    throw new DiscoveryAuditError('Could not save discovery activity. Reload saved history before retrying.', { cause });
  }
}

export interface DiscoveryEventFilter {
  runId: string;
  view: 'activity' | 'api' | 'changes' | 'overview' | 'all';
  attention?: boolean;
  keyEvents?: boolean;
  stage?: string;
  query?: string;
}
export interface ParsedDiscoveryEvent extends Omit<DiscoveryEvent, 'data'> { details: DiscoveryAuditData }
function auditTime(value: unknown): string {
  if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  throw new Error('Saved discovery audit timestamp is invalid.');
}
export async function listDiscoveryEventPage(filter: DiscoveryEventFilter, cursor?: string) {
  const client = await getRayfinClient();
  const conditions: FilterInput<DiscoveryEvent>[] = [{ runId: { eq: filter.runId } }];
  if (filter.view === 'api') conditions.push({ kind: { eq: 'api' } });
  if (filter.view === 'changes') conditions.push({ kind: { eq: 'change' } });
  if (filter.view === 'activity') conditions.push({ kind: { in: ['lifecycle', 'coverage', 'finding'] } });
  if (filter.view === 'activity' && filter.keyEvents) conditions.push({ or: [
    { severity: { in: ['warning', 'error'] } }, { kind: { eq: 'finding' } },
    { kind: { eq: 'lifecycle' }, stage: { in: ['run', 'inventory'] } },
    { kind: { eq: 'lifecycle' }, action: { in: ['workspace-completed', 'enrichment-completed', 'skipped'] } },
    { kind: { eq: 'coverage' } },
  ] });
  if (filter.view === 'overview') conditions.push({ or: [
    { kind: { eq: 'coverage' } }, { kind: { eq: 'lifecycle' }, stage: { in: ['run', 'inventory'] } },
  ] });
  if (filter.attention) conditions.push({ severity: { in: ['warning', 'error'] } });
  if (filter.stage && filter.stage !== 'all') conditions.push({ stage: { eq: filter.stage } });
  if (filter.query?.trim()) conditions.push({ or: [{ title: { contains: filter.query.trim() } }, { data: { contains: filter.query.trim() } },
    { correlationId: { eq: /^[0-9a-f-]{36}$/i.test(filter.query.trim()) ? filter.query.trim() : '00000000-0000-0000-0000-000000000000' } },
    { workspaceId: { eq: /^[0-9a-f-]{36}$/i.test(filter.query.trim()) ? filter.query.trim() : '00000000-0000-0000-0000-000000000000' } }] });
  let query = client.data.DiscoveryEvent.select([...fields]).where({ and: conditions }).orderBy({ at: 'asc', id: 'asc' }).first(25);
  if (cursor) query = query.after(cursor);
  const result = await query.executePaginated();
  if (result.hasNextPage && (!result.endCursor || result.endCursor === cursor)) throw new Error('Discovery audit pagination did not advance.');
  return { ...result, items: result.items.map(({ data, ...row }): ParsedDiscoveryEvent => ({
    ...row, at: auditTime(row.at), details: parseDiscoveryAuditData(data),
  })) };
}
export async function loadDiscoveryAuditOverview(runId: string) {
  return collectPages(cursor => listDiscoveryEventPage({ runId, view: 'overview' }, cursor));
}
export async function exportDiscoveryEvents(run: DiscoveryRun) {
  const events = await collectPages(cursor => listDiscoveryEventPage({ runId: run.id, view: 'all' }, cursor));
  return {
    version: 1, apiIdentity: 'Fabric app item owner', operationalAuditOnly: true,
    detailedTracingCollected: events.some(event => event.kind === 'api' || ['started', 'resumed'].includes(event.action)),
    disclaimer: 'Shared editable app records, not an immutable platform audit. Unconfirmed attempts do not prove dispatch or completion. Credentials and continuation tokens are not collected.',
    events,
  };
}
