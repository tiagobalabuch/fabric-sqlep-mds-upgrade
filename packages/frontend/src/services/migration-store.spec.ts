import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialPlan, recordPreflightRecovery, type MigrationEvent, type MigrationPlan } from '@/lib/migration';
import { loadMigration, parseDocument, saveMigration } from './migration-store';

const mocks = vi.hoisted(() => ({
  createChunk: vi.fn(),
  createRecord: vi.fn(),
  updateRecord: vi.fn(),
  page: vi.fn(),
  recordPage: vi.fn(),
  snapshotPage: vi.fn(),
}));
vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: async () => ({
    auth: { getSession: () => ({ isAuthenticated: true, user: { id: 'test-subject' } }) },
    data: {
      MigrationRecord: { create: mocks.createRecord, update: mocks.updateRecord, select: (fields: string[]) => {
        const query = { where: () => query, orderBy: () => query, first: () => query, after: () => query,
          executePaginated: fields.length === 2 && fields.includes('snapshotId') ? mocks.snapshotPage : mocks.recordPage };
        return query;
      } },
      EvidenceChunk: {
        create: mocks.createChunk,
        select: () => {
          const query = {
            where: () => query, orderBy: () => query, first: () => query, after: () => query,
            executePaginated: mocks.page,
          };
          return query;
        },
      },
    },
  }),
}));

const record = {
  id: '00000000-0000-0000-0000-000000000001', name: 'Validation fixture',
  workspaceId: '17e76960-6fa5-4347-8144-ba23bda1f79e', endpointId: 'df7ad3c9-412a-41a0-97a8-09fd591bc241',
  snapshotId: '00000000-0000-0000-0000-000000000002', chunkCount: 2,
  updatedAt: '2026-11-13T20:00:00Z', owner_id: 'test-subject',
};

describe('durable evidence snapshots', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.createChunk.mockResolvedValue({});
    mocks.recordPage.mockResolvedValue({ items: [], hasNextPage: false });
    mocks.createRecord.mockImplementation(async value => value);
    mocks.updateRecord.mockImplementation(async (_, value) => ({ ...record, ...value }));
    mocks.snapshotPage.mockResolvedValue({ items: [{ id: record.id, snapshotId: record.snapshotId }], hasNextPage: false });
  });

  it('does not publish an incomplete snapshot when a chunk write fails', async () => {
    mocks.createChunk.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Write rejected'));
    const document = { plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId, recovery: 'x'.repeat(5000) }, events: [] };
    await expect(saveMigration(document, record)).rejects.toThrow('Write rejected');
    expect(mocks.updateRecord).not.toHaveBeenCalled();
    expect(mocks.createRecord).not.toHaveBeenCalled();
  });

  it('publishes the new pointer only after all bounded chunks are written', async () => {
    const document = { plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId, recovery: 'x'.repeat(5000) }, events: [] };
    await saveMigration(document, record);
    expect(mocks.createChunk.mock.calls.length).toBeGreaterThan(1);
    for (const [chunk] of mocks.createChunk.mock.calls) expect(chunk.content.length).toBeLessThanOrEqual(4000);
    expect(mocks.updateRecord.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.createChunk.mock.invocationCallOrder.at(-1)!);
  });

  it('rejects a partial saved snapshot rather than returning an empty successful record', async () => {
    mocks.page.mockResolvedValue({ items: [{ ordinal: 0, content: '{}' }], hasNextPage: false });
    await expect(loadMigration(record)).rejects.toThrow('incomplete');
  });

  it('persists name-only endpoint and workspace registrations with null IDs rather than fabricated GUIDs', async () => {
    for (const kind of ['endpoint', 'workspace'] as const) {
      await saveMigration({ plan: { ...initialPlan, kind, name: `Named ${kind}` }, events: [] });
      expect(mocks.createRecord).toHaveBeenLastCalledWith(expect.objectContaining({
        kind, name: `Named ${kind}`, workspaceId: null, endpointId: null,
      }));
    }
  });

  it('uses the supplied ID as a label for ID-only registrations and rejects changes to existing IDs', async () => {
    await saveMigration({ plan: { ...initialPlan, endpointId: record.endpointId }, events: [] });
    expect(mocks.createRecord).toHaveBeenLastCalledWith(expect.objectContaining({ name: record.endpointId, endpointId: record.endpointId, workspaceId: null }));
    mocks.createChunk.mockClear();
    await expect(saveMigration({ plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId,
      endpointId: '00000000-0000-0000-0000-000000000003' }, events: [] }, record)).rejects.toThrow('cannot be changed');
    expect(mocks.createChunk).not.toHaveBeenCalled();
  });

  it('persists discovery origin and preserves it when evidence is updated or older plans omit it', async () => {
    await saveMigration({ plan: { ...initialPlan, mode: 'auto', name: 'Discovered endpoint' }, events: [] });
    expect(mocks.createRecord).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'auto' }));
    await saveMigration({ plan: { ...initialPlan, mode: undefined, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId }, events: [] }, { ...record, mode: 'auto' });
    expect(mocks.updateRecord).toHaveBeenLastCalledWith({ id: record.id }, expect.objectContaining({ mode: 'auto' }));
  });

  it('reloads mixed legacy and correlated evidence from the exact published snapshot chunks', async () => {
    const at = '2026-11-16T18:50:00Z';
    const events: MigrationEvent[] = [
      { at, action: 'Migration registered', detail: 'Existing evidence retained unchanged.' },
      { at, action: 'Version API check requested', detail: 'Recorded request.', assessment: {
        correlationId: '00000000-0000-0000-0000-000000000003', phase: 'request',
        attempt: { kind: 'version', workspaceId: record.workspaceId, endpointId: record.endpointId, state: 'Unknown', requestedAt: at,
          observedAt: at, httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Prepared.' },
      } },
    ];
    const plan = { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId };
    const saved = await saveMigration({ plan, events }, record);
    mocks.page.mockResolvedValue({ items: mocks.createChunk.mock.calls.map(([chunk]) => chunk), hasNextPage: false });
    expect((await loadMigration(saved)).events).toEqual(events);
    const malformed = structuredClone(events);
    malformed[1].assessment!.correlationId = 'invalid';
    expect(() => parseDocument(JSON.stringify({ plan, events: malformed }))).toThrow('Invalid');
  });

  it('round-trips recovery decisions and their original unknown attempt through published snapshot chunks', async () => {
    const at = '2026-11-13T18:00:00Z';
    const original: MigrationPlan = { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId,
      preflightAttempt: { kind: 'preflight', workspaceId: record.workspaceId, endpointId: record.endpointId, state: 'Unknown',
        requestedAt: at, observedAt: at, httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Uncertain original request.' } };
    const { plan, recovery } = recordPreflightRecovery(original, original.preflightAttempt!,
      { action: 'close', operationId: '', note: 'Investigated before permitting a new assessment.', confirmed: true }, 'test-subject', record.updatedAt);
    const events: MigrationEvent[] = [{ at: recovery.recordedAt, action: 'Unresolved preflight closed by operator',
      detail: recovery.note, preflightRecovery: recovery }];
    const saved = await saveMigration({ plan, events }, record, true);
    mocks.page.mockResolvedValue({ items: mocks.createChunk.mock.calls.map(([chunk]) => chunk), hasNextPage: false });
    expect(await loadMigration(saved)).toEqual({ plan, events });
    expect(mocks.snapshotPage).toHaveBeenCalledTimes(2);
    expect(() => parseDocument(JSON.stringify({ plan, events: [{ ...events[0], preflightRecovery: { ...recovery, confirmed: false } }] }))).toThrow('Invalid');
  });

  it('reloads a captured operation ID alongside the original untracked attempt and automatic retry history', async () => {
    const original = { kind: 'preflight' as const, workspaceId: record.workspaceId!, endpointId: record.endpointId!,
      requestedAt: '2026-11-13T18:00:00Z', observedAt: '2026-11-13T18:01:00Z', state: 'Unknown' as const,
      httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Original request could not be tracked.' };
    const accepted = { ...original, requestedAt: '2026-11-13T19:00:00Z', observedAt: '2026-11-13T19:01:00Z',
      state: 'Pending' as const, httpStatus: 202, operationId: '00000000-0000-0000-0000-000000000003', retryAfterSeconds: 10 };
    const document = { plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId!, endpointId: record.endpointId!, preflightAttempt: accepted },
      events: [{ at: accepted.requestedAt, action: 'Preflight retry requested', detail: 'Operator test-subject requested a new assessment.',
        assessment: { correlationId: '00000000-0000-0000-0000-000000000004', phase: 'result' as const, attempt: original } }] };
    const saved = await saveMigration(document, record, true);
    mocks.page.mockResolvedValue({ items: mocks.createChunk.mock.calls.map(([chunk]) => chunk), hasNextPage: false });
    expect(await loadMigration(saved)).toEqual(document);
  });

  it('checks the explicitly selected revision without requiring timestamps or other implicitly returned fields', async () => {
    const document = { plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId }, events: [] };
    await expect(saveMigration(document, record, true)).resolves.toMatchObject({ id: record.id });
    expect(mocks.snapshotPage).toHaveBeenCalledTimes(2);
    expect(mocks.updateRecord).toHaveBeenCalledOnce();
  });

  it('rejects a missing saved record before writing any retry evidence', async () => {
    mocks.snapshotPage.mockResolvedValueOnce({ items: [], hasNextPage: false });
    const document = { plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId }, events: [] };
    await expect(saveMigration(document, record, true)).rejects.toThrow('changed before the retry');
    expect(mocks.createChunk).not.toHaveBeenCalled();
    expect(mocks.updateRecord).not.toHaveBeenCalled();
  });

  it('rejects stale retry snapshots before writing and detects concurrent changes while chunks are being saved', async () => {
    const document = { plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId }, events: [] };
    const changed = { ...record, snapshotId: '00000000-0000-0000-0000-000000000099' };
    mocks.snapshotPage.mockResolvedValueOnce({ items: [changed], hasNextPage: false });
    await expect(saveMigration(document, record, true)).rejects.toThrow('changed before the retry');
    expect(mocks.createChunk).not.toHaveBeenCalled();
    mocks.snapshotPage.mockResolvedValueOnce({ items: [record], hasNextPage: false })
      .mockResolvedValueOnce({ items: [changed], hasNextPage: false });
    await expect(saveMigration(document, record, true)).rejects.toThrow('changed before the retry');
    expect(mocks.createChunk).toHaveBeenCalled();
    expect(mocks.updateRecord).not.toHaveBeenCalled();
  });
});
