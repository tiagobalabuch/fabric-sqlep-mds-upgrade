import { assertAssessmentAttempt, type AssessmentState } from '@rayfin-app/shared';
import { isGuid, parsePreflightRecovery, type AssessmentEventEvidence, type MigrationEvent } from './migration';

export const historyDisclaimer = 'User-recorded migration evidence, not an immutable platform audit log. Review saved text before sharing.';
export type HistoryFilter = 'all' | 'attention' | 'version' | 'preflight' | 'upgrade' | 'milestone';
export type HistoryOutcome = 'all' | AssessmentState | 'request-only' | 'unrecorded';
export type HistoryOrder = 'newest' | 'oldest';
export interface HistoryCriteria {
  category: HistoryFilter;
  search: string;
  outcome: HistoryOutcome;
  order: HistoryOrder;
}
export const defaultHistoryCriteria: HistoryCriteria = { category: 'all', search: '', outcome: 'all', order: 'newest' };
export interface HistoryContext {
  name: string;
  kind: 'endpoint' | 'workspace';
  workspaceId: string;
  endpointId: string;
}
export interface HistoryActivity {
  id: string;
  at: string;
  title: string;
  summary: string;
  category: 'version' | 'preflight' | 'upgrade' | 'milestone' | 'other';
  state?: AssessmentState;
  httpStatus?: number;
  needsAttention: boolean;
  requestOnly: boolean;
  correlationIssue: boolean;
  entries: { index: number; event: MigrationEvent }[];
}

export function parseAssessmentEvidence(value: unknown): AssessmentEventEvidence {
  if (!value || typeof value !== 'object' || !('correlationId' in value) || typeof value.correlationId !== 'string'
    || !isGuid(value.correlationId) || !('phase' in value) || (value.phase !== 'request' && value.phase !== 'result')
    || !('attempt' in value)) throw new Error('Invalid assessment history metadata.');
  assertAssessmentAttempt(value.attempt);
  const a = value.attempt;
  if (value.phase === 'request' && (a.state !== 'Unknown' || a.httpStatus !== null || a.requestId !== null)) {
    throw new Error('Invalid assessment request history.');
  }
  let version: AssessmentEventEvidence['version'];
  if ('version' in value) {
    if ((value.version !== 'V1' && value.version !== 'V2') || value.phase !== 'result' || a.kind !== 'version' || a.state !== 'Succeeded') {
      throw new Error('Invalid historical version evidence.');
    }
    version = value.version;
  }
  return {
    correlationId: value.correlationId, phase: value.phase,
    attempt: { kind: a.kind, workspaceId: a.workspaceId, endpointId: a.endpointId,
      requestedAt: a.requestedAt, observedAt: a.observedAt, state: a.state, httpStatus: a.httpStatus,
      requestId: a.requestId, operationId: a.operationId, retryAfterSeconds: a.retryAfterSeconds, message: a.message },
    ...(version ? { version } : {}),
  };
}

function category(event: MigrationEvent): HistoryActivity['category'] {
  if (event.preflightRecovery) return 'preflight';
  if (event.assessment) return event.assessment.attempt.kind;
  if (/^Version (API check requested|check: )/.test(event.action)) return 'version';
  if (/^Preflight (API assessment requested|assessment: )/.test(event.action)) return 'preflight';
  if (event.action === 'Assessment progress requested') {
    if (event.detail.startsWith('version;')) return 'version';
    if (event.detail.startsWith('preflight;')) return 'preflight';
  }
  if (['Migration registered', 'Endpoint discovered from Fabric'].includes(event.action)) return 'milestone';
  return 'other';
}

function recordedState(event: MigrationEvent): AssessmentState | undefined {
  if (event.assessment?.phase === 'result') return event.assessment.attempt.state;
  const match = /^(?:Version check|Preflight assessment): (Succeeded|Unavailable|Failed|Pending|Unknown|Unmapped)$/.exec(event.action);
  switch (match?.[1]) {
    case 'Succeeded': case 'Unavailable': case 'Failed': case 'Pending': case 'Unknown': case 'Unmapped': return match[1];
    default: return undefined;
  }
}

function activity(entries: HistoryActivity['entries'], correlationIssue: boolean): HistoryActivity {
  const last = entries[entries.length - 1].event;
  const kind = category(last);
  const requestOnly = entries.length === 1 && (last.assessment?.phase === 'request'
    || (!last.assessment && ['Version API check requested', 'Preflight API assessment requested', 'Assessment progress requested'].includes(last.action)));
  const state = requestOnly ? undefined : recordedState(last);
  const codes = [...new Set([...last.detail.matchAll(/\bHTTP\s+([1-5]\d{2})\b/g)].map(match => Number(match[1])))];
  const httpStatus = last.assessment ? last.assessment.attempt.httpStatus ?? undefined : codes.length === 1 ? codes[0] : undefined;
  const summary = last.preflightRecovery ? last.preflightRecovery.action === 'close'
    ? 'An operator closed an untrackable preflight. Its original Fabric outcome remains unknown; no cancellation or success was verified.'
    : 'An operator associated an operation ID with the original preflight. This association is operator-confirmed, not API-verified; check progress using GET.'
    : requestOnly ? 'A request was recorded, but no correlated outcome is recorded. This does not prove an operation is running.'
    : state === 'Unavailable' ? 'This API may not be available. The recorded check did not establish a verified result.'
    : state === 'Unknown' ? 'The recorded outcome is uncertain. Investigate before submitting another assessment.'
    : state === 'Unmapped' ? 'The recorded response could not be verified against the configured mapping.'
    : state === 'Failed' ? 'The recorded check failed. Review the saved response and access details.'
    : state === 'Pending' ? 'Last recorded outcome: pending. Open the workflow to check current progress; this timeline is not live monitoring.'
    : state === 'Succeeded' ? kind === 'version' ? last.assessment?.version
      ? `Recorded endpoint version: ${last.assessment.version}. Table-level migration and synchronization are separate checks.`
      : 'The version check succeeded; no structured version value was recorded.'
      : kind === 'upgrade' ? 'Upgrade results were recorded. Review per-table outcomes; synchronization, freshness, and consumer validation remain separate.'
      : 'Readiness results were recorded. This does not establish upgrade completion.'
    : last.action === 'Endpoint discovered from Fabric' ? 'Endpoint discovery was recorded. Discovery does not verify sync version or migration readiness.'
    : last.action === 'Migration registered' ? 'Migration registration was recorded. Registration is not API verification.'
    : 'Saved evidence is available in the details below.';
  return { id: `entry-${entries[0].index}`, at: last.at, title: requestOnly ? `${kind === 'preflight' ? 'Preflight' : kind === 'version' ? 'Version check' : kind === 'upgrade' ? 'Upgrade' : 'Assessment'} request recorded` : last.action,
    summary, category: kind, state, httpStatus, requestOnly, correlationIssue, entries,
    needsAttention: Boolean(last.preflightRecovery) || kind === 'upgrade' || correlationIssue || requestOnly || ['Unavailable', 'Unknown', 'Unmapped', 'Failed'].includes(state || '') };
}

export function historyActivities(events: MigrationEvent[]): HistoryActivity[] {
  const groups = new Map<string, HistoryActivity['entries']>();
  const indexed = events.map((event, index) => ({ index, event }));
  for (const entry of indexed) {
    if (!entry.event.assessment) continue;
    const key = entry.event.assessment.correlationId.toLowerCase();
    const group = groups.get(key) || [];
    group.push(entry); groups.set(key, group);
  }
  const paired = new Map<number, HistoryActivity['entries']>();
  const consumed = new Set<number>();
  for (const group of groups.values()) {
    if (group.length !== 2) continue;
    const [request, result] = group;
    const a = request.event.assessment, b = result.event.assessment;
    if (a?.phase !== 'request' || b?.phase !== 'result' || a.attempt.kind !== b.attempt.kind
      || a.attempt.workspaceId.toLowerCase() !== b.attempt.workspaceId.toLowerCase()
      || a.attempt.endpointId.toLowerCase() !== b.attempt.endpointId.toLowerCase()
      || (a.attempt.operationId && a.attempt.operationId.toLowerCase() !== b.attempt.operationId?.toLowerCase())) continue;
    paired.set(request.index, group); consumed.add(result.index);
  }
  return indexed.filter(entry => !consumed.has(entry.index)).map(entry => {
    const group = paired.get(entry.index);
    const related = entry.event.assessment && groups.get(entry.event.assessment.correlationId.toLowerCase());
    return activity(group || [entry], !group && Boolean(related && related.length > 1));
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)
    || b.entries[b.entries.length - 1].index - a.entries[a.entries.length - 1].index);
}

export function matchesHistoryFilter(activity: HistoryActivity, filter: HistoryFilter) {
  return filter === 'all' || (filter === 'attention' ? activity.needsAttention : activity.category === filter);
}

export function selectHistoryActivities(activities: HistoryActivity[], criteria: HistoryCriteria) {
  const search = criteria.search.trim().toLowerCase();
  return activities.filter(item => {
    if (!matchesHistoryFilter(item, criteria.category)) return false;
    const outcome = item.requestOnly ? 'request-only' : item.state || 'unrecorded';
    if (criteria.outcome !== 'all' && criteria.outcome !== outcome) return false;
    if (!search) return true;
    const recorded = item.entries.flatMap(({ event }) => {
      const evidence = event.assessment;
      return [event.action, event.detail, ...(evidence ? [
        evidence.correlationId, evidence.attempt.workspaceId, evidence.attempt.endpointId,
        evidence.attempt.requestId, evidence.attempt.operationId, evidence.attempt.message,
      ] : []), ...(event.preflightRecovery ? [event.preflightRecovery.recordedBy, event.preflightRecovery.note,
        event.preflightRecovery.operationId, event.preflightRecovery.attempt.message] : [])];
    });
    return [item.title, item.summary, ...recorded].some(value => value?.toLowerCase().includes(search));
  }).sort((a, b) => {
    const time = (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0);
    const tie = a.entries[a.entries.length - 1].index - b.entries[b.entries.length - 1].index;
    return (time || tie) * (criteria.order === 'oldest' ? 1 : -1);
  });
}

export function groupHistoryActivities(activities: HistoryActivity[]) {
  const groups = new Map<string, HistoryActivity[]>();
  for (const item of activities) {
    const date = new Date(item.at);
    const day = Number.isNaN(date.getTime()) ? 'Unknown date' : date.toISOString().slice(0, 10);
    const group = groups.get(day) || [];
    group.push(item);
    groups.set(day, group);
  }
  return [...groups].map(([day, items]) => ({ day, items }));
}

export function historyEvidence(context: HistoryContext, activities: HistoryActivity[], scope: 'all' | 'filtered', filter: HistoryFilter,
  criteria: HistoryCriteria = { ...defaultHistoryCriteria, category: filter }) {
  return {
    schemaVersion: 1, generatedAt: new Date().toISOString(), disclaimer: historyDisclaimer,
    scope: { selection: scope, filter: scope === 'all' ? 'all' : filter },
    criteria: { ...(scope === 'all' ? defaultHistoryCriteria : { ...criteria, category: filter }), timeZone: 'UTC', includesCollapsedGroups: true },
    item: { name: context.name, kind: context.kind, workspaceId: context.workspaceId, endpointId: context.endpointId },
    activityCount: activities.length, savedEntryCount: activities.reduce((count, item) => count + item.entries.length, 0),
    activities: activities.map(item => ({
      at: item.at, title: item.title, summary: item.summary, category: item.category,
      state: item.state, httpStatus: item.httpStatus, correlationIssue: item.correlationIssue,
      savedEntries: item.entries.map(({ index, event }) => ({
        sourceIndex: index, at: event.at, action: event.action, detail: event.detail,
        ...(event.assessment ? { assessment: parseAssessmentEvidence(event.assessment) } : {}),
        ...(event.preflightRecovery ? { preflightRecovery: parsePreflightRecovery(event.preflightRecovery) } : {}),
      })),
    })),
  };
}

export function historyEvidenceText(evidence: ReturnType<typeof historyEvidence>) {
  return [
    'MD SyncLens - migration evidence', evidence.disclaimer,
    `Exported: ${evidence.generatedAt}`, `Scope: ${evidence.scope.selection} (${evidence.scope.filter})`,
    `Criteria: search=${JSON.stringify(evidence.criteria.search)}; outcome=${evidence.criteria.outcome}; order=${evidence.criteria.order}; timezone=UTC; includes collapsed groups`,
    `Item: ${evidence.item.name}`, `Workspace ID: ${evidence.item.workspaceId || 'Not recorded'}`,
    `SQL endpoint ID: ${evidence.item.endpointId || 'Not recorded'}`,
    `${evidence.activityCount} activities; ${evidence.savedEntryCount} saved entries`,
    ...evidence.activities.flatMap(item => [
      '', `${item.at} | ${item.title}${item.httpStatus ? ` | HTTP ${item.httpStatus}` : ''}`, item.summary,
      ...item.savedEntries.flatMap(entry => [
        `Saved entry ${entry.sourceIndex}: ${entry.at} | ${entry.action}`, entry.detail,
        ...(entry.assessment ? [`App attempt ID: ${entry.assessment.correlationId}`,
          `Recorded target: workspace ${entry.assessment.attempt.workspaceId}; endpoint ${entry.assessment.attempt.endpointId}`,
          `Requested: ${entry.assessment.attempt.requestedAt}; observed: ${entry.assessment.attempt.observedAt}`,
          `Request ID: ${entry.assessment.attempt.requestId || 'Not recorded'}; operation ID: ${entry.assessment.attempt.operationId || 'Not recorded'}`,
          `Recorded response: ${entry.assessment.attempt.message}`] : []),
        ...(entry.preflightRecovery ? [
          `Operator recovery: ${entry.preflightRecovery.action}; recorded by ${entry.preflightRecovery.recordedBy} at ${entry.preflightRecovery.recordedAt}`,
          `Original preflight: ${entry.preflightRecovery.attempt.requestedAt}; outcome ${entry.preflightRecovery.attempt.state}`,
          `Operator-supplied operation ID: ${entry.preflightRecovery.operationId || 'Not supplied'}`,
          `Investigation note: ${entry.preflightRecovery.note}`,
          `Original response: ${entry.preflightRecovery.attempt.message}`,
        ] : []),
      ]),
    ]),
  ].join('\n');
}
