import { describe, expect, it } from 'vitest';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import { defaultHistoryCriteria, groupHistoryActivities, historyActivities, historyEvidence, historyEvidenceText, matchesHistoryFilter, parseAssessmentEvidence, selectHistoryActivities } from './migration-history';
import { initialPlan, recordPreflightRecovery, type MigrationEvent } from './migration';

const workspaceId = '00000000-0000-0000-0000-000000000001';
const endpointId = '00000000-0000-0000-0000-000000000002';
const correlationId = '00000000-0000-0000-0000-000000000003';
const at = '2026-11-16T18:50:00Z';
const attempt: AssessmentAttempt = { kind: 'version', workspaceId, endpointId, requestedAt: at, observedAt: at,
  state: 'Unknown', httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Request prepared.' };
function pair(): MigrationEvent[] {
  return [
    { at, action: 'Version API check requested', detail: `version; workspace ${workspaceId}; endpoint ${endpointId}.`,
      assessment: { correlationId, phase: 'request', attempt: { ...attempt } } },
    { at, action: 'Version check: Unavailable', detail: 'Fabric returned HTTP 404. HTTP 404.',
      assessment: { correlationId, phase: 'result', attempt: { ...attempt, state: 'Unavailable', httpStatus: 404, requestId: 'original-request-id', message: 'API unavailable.' } } },
  ];
}

describe('recorded migration history', () => {
  it('keeps operator recovery separate from API outcomes and retains its exact original attempt in exports', () => {
    const original = { ...attempt, kind: 'preflight' as const };
    const { recovery } = recordPreflightRecovery({ ...initialPlan, workspaceId, endpointId, preflightAttempt: original }, original,
      { action: 'close', operationId: '', note: 'Investigated original request; no cancellation or success was verified.', confirmed: true },
      'recovery-operator', '2026-11-16T19:00:00Z');
    const events: MigrationEvent[] = [
      { at, action: 'Preflight assessment: Unknown', detail: 'Original unknown response.',
        assessment: { correlationId, phase: 'result', attempt: original } },
      { at: recovery.recordedAt, action: 'Unresolved preflight closed by operator', detail: recovery.note, preflightRecovery: recovery },
    ];
    const items = historyActivities(events);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ category: 'preflight', needsAttention: true });
    expect(items[0].state).toBeUndefined();
    expect(items[0].summary).toContain('original Fabric outcome remains unknown');
    expect(items[1].state).toBe('Unknown');
    const exported = historyEvidence({ name: 'Recovery endpoint', kind: 'endpoint', workspaceId, endpointId }, items, 'all', 'all');
    expect(exported.activities[0].savedEntries[0].preflightRecovery).toEqual(recovery);
    expect(historyEvidenceText(exported)).toContain('recovery-operator');
    expect(historyEvidenceText(exported)).toContain(original.message);
    expect(selectHistoryActivities(items, { ...defaultHistoryCriteria, search: 'recovery-operator' })).toHaveLength(1);
  });

  it('pairs only explicit correlation while preserving both original entries and their full target', () => {
    const events = pair();
    const [item] = historyActivities(events);
    expect(item.entries.map(entry => entry.event)).toEqual(events);
    expect(item.title).toBe('Version check: Unavailable');
    expect(item.httpStatus).toBe(404);
    expect(item.needsAttention).toBe(true);
    expect(historyActivities(events)).toHaveLength(1);
    const legacy = events.map(({ at, action, detail }) => ({ at, action, detail }));
    expect(historyActivities(legacy)).toHaveLength(2);
    expect(historyActivities(legacy).find(item => item.requestOnly)?.summary).toContain('does not prove an operation is running');
  });

  it.each(['target', 'kind', 'operation', 'duplicate'] as const)('leaves conflicting %s correlations separate instead of guessing', conflict => {
    const events = pair();
    const result = events[1].assessment!;
    if (conflict === 'target') result.attempt.endpointId = '00000000-0000-0000-0000-000000000004';
    if (conflict === 'kind') result.attempt.kind = 'preflight';
    if (conflict === 'operation') events[0].assessment!.attempt.operationId = '00000000-0000-0000-0000-000000000005';
    if (conflict === 'duplicate') events.push({ ...events[1] });
    const items = historyActivities(events);
    expect(items).toHaveLength(events.length);
    expect(items.every(item => item.entries.length === 1 && item.correlationIssue && item.needsAttention)).toBe(true);
  });

  it('keeps an unresolved request distinct from an observed pending operation, including across reload', () => {
    const events = pair();
    const request = historyActivities([events[0]])[0];
    expect(request.requestOnly).toBe(true);
    expect(request.state).toBeUndefined();
    const result = events[1].assessment!;
    result.attempt.state = 'Pending';
    result.attempt.httpStatus = 202;
    result.attempt.operationId = '00000000-0000-0000-0000-000000000005';
    const pending = historyActivities(events)[0];
    expect(pending.requestOnly).toBe(false);
    expect(pending.state).toBe('Pending');
    expect(pending.summary).toContain('not live monitoring');
  });

  it('preserves independent interleaved attempts with identical timestamps and does not collapse repeated failures', () => {
    const first = pair(), second = pair();
    second.forEach(event => { event.assessment!.correlationId = '00000000-0000-0000-0000-000000000004'; });
    const items = historyActivities([first[0], second[0], first[1], second[1]]);
    expect(items).toHaveLength(2);
    expect(items[0].entries.map(entry => entry.index)).toEqual([1, 3]);
    expect(items[1].entries.map(entry => entry.index)).toEqual([0, 2]);
  });

  it('correlates a progress GET by explicit IDs, not client/server clock agreement or GUID casing', () => {
    const events = pair();
    events[0].assessment!.correlationId = 'ABCDEFAB-0000-0000-0000-000000000003';
    events[1].assessment!.correlationId = events[0].assessment!.correlationId.toLowerCase();
    events.forEach(event => { event.assessment!.attempt.kind = 'preflight'; });
    events[0].assessment!.attempt.operationId = 'ABCDEFAB-0000-0000-0000-000000000005';
    events[1].assessment!.attempt.operationId = events[0].assessment!.attempt.operationId!.toLowerCase();
    events[1].at = '2026-11-16T18:49:59Z';
    expect(historyActivities(events)).toHaveLength(1);
    expect(events[0].assessment!.correlationId).toBe('ABCDEFAB-0000-0000-0000-000000000003');
  });

  it('validates structured snapshots and projects only allowed fields rather than retaining arbitrary payloads', () => {
    const value = { ...pair()[1].assessment!, extra: 'ignored', attempt: { ...pair()[1].assessment!.attempt, extra: 'ignored' } };
    const parsed = parseAssessmentEvidence(value);
    expect(parsed).not.toHaveProperty('extra');
    expect(parsed.attempt).not.toHaveProperty('extra');
    expect(() => parseAssessmentEvidence({ ...value, correlationId: 'not-an-id' })).toThrow('Invalid');
    expect(() => parseAssessmentEvidence({ ...value, phase: 'request' })).toThrow('Invalid assessment request');
    expect(() => parseAssessmentEvidence({ ...value, version: 'V2' })).toThrow('Invalid historical version');
    expect(() => parseAssessmentEvidence({ ...value, attempt: { ...value.attempt, state: 'Succeeded' }, version: 'V2' })).not.toThrow();
  });

  it('exports explicit scope, full IDs, original UTC timestamps and all selected saved entries without later state', () => {
    const events: MigrationEvent[] = [...pair(), { at: '2026-11-16T17:00:00Z', action: 'Migration registered', detail: 'User-recorded planning evidence.' }];
    const items = historyActivities(events);
    const context = { name: 'AdventureWorks', kind: 'endpoint' as const, workspaceId, endpointId };
    const all = historyEvidence(context, items, 'all', 'milestone');
    expect(all.scope).toEqual({ selection: 'all', filter: 'all' });
    expect(all.activityCount).toBe(2);
    expect(all.savedEntryCount).toBe(3);
    const filtered = historyEvidence(context, items.filter(item => matchesHistoryFilter(item, 'attention')), 'filtered', 'attention');
    expect(filtered.activityCount).toBe(1);
    expect(filtered.savedEntryCount).toBe(2);
    expect(filtered.activities[0].savedEntries[1].assessment?.attempt.requestId).toBe('original-request-id');
    const text = historyEvidenceText(filtered);
    expect(text).toContain(workspaceId);
    expect(text).toContain(endpointId);
    expect(text).toContain(at);
    expect(text).toContain('not an immutable platform audit log');
    expect(text).not.toContain('Migration registered');
  });

  it('uses UTC calendar boundaries rather than the saved offset or the host timezone', () => {
    const items = historyActivities([
      { at: '2026-11-17T00:30:00+02:00', action: 'Before midnight UTC', detail: '' },
      { at: '2026-11-16T23:30:00-02:00', action: 'After midnight UTC', detail: '' },
      { at: '2026-11-17T00:00:00Z', action: 'Midnight UTC', detail: '' },
    ]);
    expect(groupHistoryActivities(items).map(group => [group.day, group.items.map(item => item.title)])).toEqual([
      ['2026-11-17', ['After midnight UTC', 'Midnight UTC']],
      ['2026-11-16', ['Before midnight UTC']],
    ]);
  });

  it('orders ties deterministically by original entry position without changing identity, pairing or inputs', () => {
    const events = [...pair(), { at, action: 'Migration registered', detail: 'Planning' }];
    const items = historyActivities(events);
    const newest = selectHistoryActivities(items, defaultHistoryCriteria);
    const oldest = selectHistoryActivities(items, { ...defaultHistoryCriteria, order: 'oldest' });
    expect(newest.map(item => item.id)).toEqual(['entry-2', 'entry-0']);
    expect(oldest.map(item => item.id)).toEqual(['entry-0', 'entry-2']);
    expect(oldest[0]).toBe(newest[1]);
    expect(oldest[0].entries.map(entry => entry.index)).toEqual([0, 1]);
    expect(items.map(item => item.id)).toEqual(['entry-2', 'entry-0']);
    expect(events).toHaveLength(3);
  });

  it('combines category, recorded outcome and case-insensitive search over saved evidence only', () => {
    const events = pair();
    events[1].assessment!.attempt.operationId = 'recorded-operation-id';
    const items = historyActivities([...events, { at, action: 'Migration registered', detail: 'Planning' }]);
    for (const search of ['  ORIGINAL-REQUEST-ID ', workspaceId, endpointId, correlationId, 'recorded-operation-id', 'API unavailable.', 'Fabric returned HTTP 404.', 'Version check: Unavailable', 'did not establish a verified result']) {
      expect(selectHistoryActivities(items, { category: 'version', outcome: 'Unavailable', search, order: 'newest' }).map(item => item.id)).toEqual(['entry-0']);
    }
    expect(selectHistoryActivities(items, { ...defaultHistoryCriteria, search: 'AdventureWorks' })).toEqual([]);
    expect(selectHistoryActivities(items, { ...defaultHistoryCriteria, outcome: 'Succeeded' })).toEqual([]);
    expect(selectHistoryActivities(items, { ...defaultHistoryCriteria, category: 'preflight', outcome: 'Unavailable' })).toEqual([]);
    expect(selectHistoryActivities(items, { ...defaultHistoryCriteria, outcome: 'unrecorded' }).map(item => item.title)).toEqual(['Migration registered']);
    const request = historyActivities(events.slice(0, 1));
    expect(selectHistoryActivities(request, { ...defaultHistoryCriteria, outcome: 'request-only' })).toEqual(request);
    expect(selectHistoryActivities(request, { ...defaultHistoryCriteria, outcome: 'Unknown' })).toEqual([]);
  });

  it('retains unresolved correlation warnings under combined filters and adds explicit export criteria without changing scope', () => {
    const events = pair();
    events.push({ ...events[1] });
    const items = historyActivities(events);
    const criteria = { ...defaultHistoryCriteria, category: 'attention' as const, outcome: 'Unavailable' as const, search: 'original-request-id', order: 'oldest' as const };
    const selected = selectHistoryActivities(items, criteria);
    expect(selected).toHaveLength(2);
    expect(selected.every(item => item.correlationIssue && item.entries.length === 1)).toBe(true);
    const context = { name: 'AdventureWorks', kind: 'endpoint' as const, workspaceId, endpointId };
    const exported = historyEvidence(context, selected, 'filtered', 'attention', criteria);
    expect(exported.scope).toEqual({ selection: 'filtered', filter: 'attention' });
    expect(exported.criteria).toEqual({ ...criteria, timeZone: 'UTC', includesCollapsedGroups: true });
    expect(exported.activities.flatMap(item => item.savedEntries.map(entry => entry.sourceIndex))).toEqual([1, 2]);
    expect(exported.activities.every(item => item.correlationIssue)).toBe(true);
    const all = historyEvidence(context, items, 'all', 'attention', criteria);
    expect(all.criteria).toEqual({ ...defaultHistoryCriteria, timeZone: 'UTC', includesCollapsedGroups: true });
    expect(all.savedEntryCount).toBe(3);
  });
});
