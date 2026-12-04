import type { DiscoveryIssue, DiscoveryRun } from '@rayfin-app/shared';
import type { FilterInput } from '@microsoft/rayfin-data';
import { getRayfinClient } from '@/lib/rayfin-client';
import { confirmedIssueResolution, discoveryFindings, observationTime } from '@/lib/discovery-issues';
import type { DiscoverySnapshot } from './fabric-discovery';
import { collectPages, stableId } from './evidence-blobs';
import { dateText } from './discovery-store';

const fields = ['id', 'kind', 'resourceId', 'area', 'code', 'message', 'affectedItems', 'firstSeenAt', 'lastSeenAt', 'lastRunId',
  'acknowledgedAt', 'resolvedAt', 'userResolvedAt', 'resolutionNote', 'owner_id'] as const;
export interface IssueFilter { state: 'unreviewed' | 'unresolved' | 'acknowledged' | 'resolved' | 'all'; query: string; runId?: string }
function normalizeIssue(issue: DiscoveryIssue): DiscoveryIssue {
  return { ...issue, firstSeenAt: dateText(issue.firstSeenAt), lastSeenAt: dateText(issue.lastSeenAt),
    acknowledgedAt: dateText(issue.acknowledgedAt), resolvedAt: dateText(issue.resolvedAt),
    userResolvedAt: issue.userResolvedAt ? dateText(issue.userResolvedAt) : '', resolutionNote: issue.resolutionNote ?? '' };
}

export interface IssueSummary { unreviewed: number; unresolved: number }
export async function loadIssueSummary(): Promise<IssueSummary> {
  const client = await getRayfinClient();
  const rows = await collectPages(cursor => {
    let query = client.data.DiscoveryIssue.select(['id', 'acknowledgedAt']).where({ resolvedAt: { eq: '' } }).orderBy({ id: 'asc' }).first(200);
    if (cursor) query = query.after(cursor);
    return query.executePaginated();
  });
  return { unresolved: rows.length, unreviewed: rows.filter(row => !dateText(row.acknowledgedAt)).length };
}

export async function listIssuePage(filter: IssueFilter, cursor?: string) {
  const client = await getRayfinClient();
  const conditions: FilterInput<DiscoveryIssue>[] = [];
  if (filter.runId) conditions.push({ lastRunId: { eq: filter.runId } });
  if (filter.state === 'unreviewed') conditions.push({ resolvedAt: { eq: '' }, acknowledgedAt: { eq: '' } });
  if (filter.state === 'unresolved') conditions.push({ resolvedAt: { eq: '' } });
  if (filter.state === 'acknowledged') conditions.push({ resolvedAt: { eq: '' }, acknowledgedAt: { neq: '' } });
  if (filter.state === 'resolved') conditions.push({ resolvedAt: { neq: '' } });
  if (filter.query.trim()) conditions.push({ or: [{ area: { contains: filter.query.trim() } }, { code: { contains: filter.query.trim() } }, { message: { contains: filter.query.trim() } }, { affectedItems: { contains: filter.query.trim() } }] });
  let query = client.data.DiscoveryIssue.select([...fields]).where({ and: conditions }).orderBy({ lastSeenAt: 'desc', id: 'desc' }).first(25);
  if (cursor) query = query.after(cursor);
  const result = await query.executePaginated();
  if (result.hasNextPage && (!result.endCursor || result.endCursor === cursor)) throw new Error('Issue pagination reference is missing.');
  return { ...result, items: result.items.map(normalizeIssue) };
}

export async function acknowledgeIssue(id: string, acknowledge: boolean) {
  return withIssueLock(async () => {
    const { client, issue } = await getIssue(id);
    if (issue.resolvedAt) throw new Error('Only an unresolved issue can be acknowledged.');
    return client.data.DiscoveryIssue.update({ id }, { acknowledgedAt: acknowledge ? new Date().toISOString() : '' });
  });
}

async function getIssue(id: string) {
  const client = await getRayfinClient();
  const result = await client.data.DiscoveryIssue.select([...fields]).where({ id: { eq: id } }).first(1).executePaginated();
  if (!result.items[0]) throw new Error('This finding is not available to the signed-in user.');
  return { client, issue: normalizeIssue(result.items[0]) };
}

export async function resolveIssue(id: string, note: string) {
  const reason = note.trim();
  if (!reason || reason.length > 1000) throw new Error('Record a resolution reason of 1 to 1,000 characters.');
  return withIssueLock(async () => {
    const { client, issue } = await getIssue(id);
    if (issue.resolvedAt) throw new Error('This finding is already resolved. Reload its current state.');
    const at = new Date().toISOString();
    if (observationTime(issue.lastSeenAt) > observationTime(at)) throw new Error('The finding has a future observation timestamp. Investigate before resolving it.');
    return client.data.DiscoveryIssue.update({ id }, { resolvedAt: at, userResolvedAt: at, resolutionNote: reason });
  });
}

export async function reopenIssue(id: string) {
  return withIssueLock(async () => {
    const { client, issue } = await getIssue(id);
    if (!issue.resolvedAt) throw new Error('This finding is already open. Reload its current state.');
    return client.data.DiscoveryIssue.update({ id }, { resolvedAt: '', acknowledgedAt: '' });
  });
}

function withIssueLock<T>(action: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request('mdsynclens-discovery-issues', action) : action();
}

export async function reconcileDiscoveryIssues(snapshot: DiscoverySnapshot | undefined, runs: DiscoveryRun[]) {
  if (!snapshot && !runs.length) return;
  async function reconcile() {
    const client = await getRayfinClient();
    const session = client.auth.getSession();
    if (!session.isAuthenticated || !session.user) throw new Error('Sign in before saving issue review state.');
    const owner_id = session.user.id;
    const findings = discoveryFindings(snapshot, runs);
    const current = await Promise.all(findings.map(async finding => ({ finding, id: await stableId(`discovery-issue/${finding.key}`) })));
    const open = (await collectPages(cursor => {
      let query = client.data.DiscoveryIssue.select([...fields]).where({ or: [
        { resolvedAt: { eq: '' } }, { resolvedAt: { neq: '' }, userResolvedAt: { neq: '' } },
      ] }).orderBy({ id: 'asc' }).first(100);
      if (cursor) query = query.after(cursor);
      return query.executePaginated();
    })).map(normalizeIssue).filter(issue => !issue.resolvedAt || Boolean(issue.userResolvedAt
      && observationTime(issue.userResolvedAt) === observationTime(issue.resolvedAt)));
    const existing = new Map(open.map(issue => [issue.id, issue]));
    for (let offset = 0; offset < current.length; offset += 100) {
      const batch = current.slice(offset, offset + 100);
      const found = await collectPages(cursor => {
        let query = client.data.DiscoveryIssue.select([...fields]).where({ or: batch.map(({ finding }) => ({
          kind: { eq: finding.kind }, resourceId: { eq: finding.resourceId }, code: { eq: finding.code },
        })) }).first(100);
        if (cursor) query = query.after(cursor);
        return query.executePaginated();
      });
      for (const issue of found) existing.set(issue.id, normalizeIssue(issue));
    }
    const byFinding = new Map([...existing.values()]
      .sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt) || a.id.localeCompare(b.id))
      .map(issue => [`${issue.kind}:${issue.resourceId}:${issue.code}`, issue]));
    for (const item of current) {
      const { finding } = item;
      // Reuse legacy user-scoped IDs so sharing preserves saved review state.
      const previous = byFinding.get(finding.key);
      const id = previous?.id ?? item.id;
      item.id = id;
      const observedAt = new Date(observationTime(finding.observedAt)).toISOString();
      const issue: DiscoveryIssue = { id, kind: finding.kind, resourceId: finding.resourceId, area: finding.area, code: finding.code,
        message: finding.message.slice(0, 4000), affectedItems: JSON.stringify(finding.affected), firstSeenAt: previous?.firstSeenAt || observedAt,
        lastSeenAt: observedAt, lastRunId: finding.runId, acknowledgedAt: previous && !previous.resolvedAt ? previous.acknowledgedAt : '',
        resolvedAt: '', userResolvedAt: previous?.userResolvedAt || '', resolutionNote: previous?.resolutionNote || '', owner_id };
      if (previous) {
        const fresh = previous.resolvedAt ? observationTime(observedAt) > observationTime(previous.resolvedAt)
          : observationTime(previous.lastSeenAt) <= observationTime(observedAt);
        if (fresh && JSON.stringify(previous) !== JSON.stringify(issue)) await client.data.DiscoveryIssue.update({ id }, issue);
      } else await client.data.DiscoveryIssue.create(issue);
    }
    const currentIds = new Set(current.map(item => item.id));
    for (const issue of open) {
      const resolvedAt = !currentIds.has(issue.id) ? confirmedIssueResolution(issue, snapshot, runs) : undefined;
      if (resolvedAt && (!issue.resolvedAt || observationTime(resolvedAt) > observationTime(issue.resolvedAt))) {
        await client.data.DiscoveryIssue.update({ id: issue.id }, { resolvedAt: new Date(observationTime(resolvedAt)).toISOString() });
      }
    }
  }
  await withIssueLock(reconcile);
}
