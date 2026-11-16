import { describe, expect, it, vi } from 'vitest';
import { applyAssessment, runMigrationAssessment } from './migration-assessment';
import { initialPlan, migrationGates, newTable, parsePlan, updateTableInventory } from '@/lib/migration';
import type { AssessmentResult } from '@rayfin-app/shared';

const api = vi.hoisted(() => ({ version: vi.fn(), preflight: vi.fn() }));
vi.mock('@/lib/rayfin-client', () => ({ getRayfinClient: async () => ({ functions: {
  checkMetadataSyncVersion: { invoke: api.version }, runMetadataSyncPreflight: { invoke: api.preflight },
} }) }));
const plan = { ...initialPlan, workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002' };
function result(kind: 'version' | 'preflight'): AssessmentResult {
  const at = new Date().toISOString();
  return { attempt: { kind, workspaceId: plan.workspaceId, endpointId: plan.endpointId, state: 'Succeeded', requestedAt: at, observedAt: at,
    httpStatus: 200, requestId: 'trace', operationId: null, retryAfterSeconds: null, message: 'Test adapter result' }, version: kind === 'version' ? 'V2' : null,
    tables: kind === 'preflight' ? [{ name: 'dbo.Ready', readiness: 'pass', finding: '' }] : null };
}

describe('migration assessment boundary', () => {
  it('uses the generated functions and rejects results for another endpoint', async () => {
    api.version.mockResolvedValueOnce(result('version'));
    expect((await runMigrationAssessment(plan, 'version')).version).toBe('V2');
    expect(api.version).toHaveBeenCalledWith({ workspaceId: plan.workspaceId, endpointId: plan.endpointId, operationId: '' }, { timeoutMs: 100000 });
    const wrong = result('preflight');
    wrong.attempt.endpointId = '00000000-0000-0000-0000-000000000003';
    api.preflight.mockResolvedValueOnce(wrong);
    await expect(runMigrationAssessment(plan, 'preflight')).rejects.toThrow(/does not match/);
  });

  it('keeps missing expected tables unresolved and does not automatically approve an unknown inventory', () => {
    const next = applyAssessment({ ...plan, tables: [newTable('dbo.Missing')] }, result('preflight'));
    expect(next.tables).toHaveLength(2);
    expect(next.tables[1]).toMatchObject({ name: 'dbo.Missing', readiness: 'unknown' });
    expect(next.inventoryReconciled).toBe(false);
    expect(applyAssessment(plan, result('preflight')).inventoryReconciled).toBe(false);
    expect(applyAssessment({ ...plan, tables: [newTable('dbo.Ready')] }, result('preflight')).inventoryReconciled).toBe(false);
  });

  it('preserves prior evidence but invalidates its gate after a failed API attempt, including after reload', () => {
    const at = new Date().toISOString();
    const baseline = { ...plan, preparationConfirmed: true, workspaceSetting: true, permissionsConfirmed: true, tables: [newTable('dbo.Ready')],
      version: 'V2' as const, versionCheckedAt: at, versionEvidence: 'Previously recorded version' };
    expect(migrationGates(baseline)[0]).toBe(true);
    const failed = result('version');
    failed.attempt.state = 'Unavailable';
    failed.attempt.httpStatus = 404;
    failed.version = null;
    const next = parsePlan(JSON.stringify(applyAssessment(baseline, failed)));
    expect(next.version).toBe('V2');
    expect(next.versionAttempt?.httpStatus).toBe(404);
    expect(migrationGates(next)[0]).toBe(false);
  });

  it('accepts equivalent GUID casing but rejects imported attempts belonging to another endpoint', () => {
    const receipt = result('version');
    const next = applyAssessment(plan, receipt);
    const mixed = { ...next, workspaceId: 'ABCDEFAB-0000-0000-0000-000000000001',
      versionAttempt: { ...receipt.attempt, workspaceId: 'abcdefab-0000-0000-0000-000000000001' } };
    expect(parsePlan(JSON.stringify(mixed)).versionAttempt?.state).toBe('Succeeded');
    expect(() => parsePlan(JSON.stringify({ ...next, endpointId: '00000000-0000-0000-0000-000000000003' }))).toThrow(/does not belong/);
  });

  it('does not forget an unresolved operation when the expected table scope is edited', () => {
    const pending = result('preflight');
    pending.attempt.state = 'Unknown';
    pending.tables = null;
    const changed = updateTableInventory(applyAssessment(plan, pending), 'dbo.Other');
    expect(changed.preflightAttempt?.state).toBe('Unknown');
    expect(changed.preflightEvidence).toBe('');
    expect(changed.inventoryReconciled).toBe(false);
  });
});
