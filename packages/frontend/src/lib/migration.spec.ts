import { describe, expect, it } from 'vitest';
import { canRegister, initialPlan, migrationGates, migrationStatus, newTable, parseNotebookDiscovery, parsePlan, reconcileTables, type MigrationPlan } from './migration';

const now = Date.parse('2026-11-13T20:00:00Z');

function complete(): MigrationPlan {
  return {
    ...initialPlan,
    workspaceId: '00000000-0000-0000-0000-000000000003',
    endpointId: '00000000-0000-0000-0000-000000000001', name: 'Verified endpoint',
    owner: 'Upgrade owner', maintenanceWindow: 'Approved change window', observationEnd: '2026-11-13T19:00:00Z',
    recovery: 'Reviewed recovery reference', writers: 'Job inventory reference', consumers: 'Consumer test reference',
    freshnessTarget: 'Under 60 seconds', workspaceSetting: true, permissionsConfirmed: true,
    version: 'V2', versionCheckedAt: '2026-11-13T18:00:00Z', versionEvidence: 'Recorded status response',
    tables: [{ ...newTable('dbo.required'), readiness: 'pass', version: 'V2', synchronization: 'pass',
      freshness: 'pass', schema: 'pass', consumers: 'pass', evidence: 'Reviewed per-table results and validation' }],
    preflightAt: '2026-11-13T16:00:00Z', preflightEvidence: 'Assessment result reference', inventoryReconciled: true,
    operation: 'Succeeded', operationId: '00000000-0000-0000-0000-000000000002',
    submittedAt: '2026-11-13T17:00:00Z', operationEvidence: 'Terminal response and per-table results',
    pipelinesReviewed: true, pipelinesTested: true, acceptanceEvidence: 'E2E and consumer rerun evidence',
  };
}

describe('migration acceptance', () => {
  it('allows minimal registrations without weakening endpoint migration acceptance', () => {
    expect(canRegister({ ...initialPlan, name: 'Named endpoint' })).toBe(true);
    expect(canRegister({ ...initialPlan, endpointId: complete().endpointId })).toBe(true);
    expect(canRegister({ ...initialPlan, kind: 'workspace', name: 'Named workspace' })).toBe(true);
    expect(canRegister({ ...initialPlan, kind: 'workspace', workspaceId: complete().workspaceId })).toBe(true);
    expect(canRegister(initialPlan)).toBe(false);
    expect(canRegister({ ...initialPlan, name: 'Endpoint', endpointId: 'invalid' })).toBe(false);
    expect(migrationGates({ ...initialPlan, name: 'Named endpoint' }, now)).toEqual([false, false, false, false]);
    expect(migrationGates({ ...complete(), kind: 'workspace' }, now)).toEqual([false, false, false, false]);
    expect(migrationStatus({ ...initialPlan, name: 'Named endpoint', operation: 'Unknown' })).toBe('Investigate operation');
  });
  it('requires table-level proof even when the endpoint reports V2', () => {
    const plan = complete();
    plan.tables.push(newTable('dbo.missing'));
    expect(migrationGates(plan, now)[3]).toBe(false);
    expect(migrationStatus(plan)).toBe('Partial / unresolved');
    plan.tables = [];
    expect(migrationGates(plan, now)).toEqual([true, false, false, false]);
  });

  it('keeps partial upgrades and unknown operation outcomes open', () => {
    const plan = complete();
    plan.tables[0].version = 'V1';
    expect(migrationGates(plan, now)[3]).toBe(false);
    plan.tables[0].version = 'V2';
    plan.operation = 'Unknown';
    expect(migrationGates(plan, now)[2]).toBe(false);
    expect(migrationStatus(plan)).toBe('Investigate operation');
  });

  it('finishes at table validation without informational preparation or pipeline gates', () => {
    const plan = { ...complete(), owner: '', maintenanceWindow: '', recovery: '', writers: '', consumers: '', freshnessTarget: '',
      observationEnd: '', workspaceSetting: false, permissionsConfirmed: false, preparationConfirmed: false,
      pipelinesReviewed: false, pipelinesTested: false, acceptanceEvidence: '' };
    expect(migrationGates(plan, now)).toEqual([true, true, true, true]);
    expect(migrationStatus(parsePlan(JSON.stringify(plan)))).toBe('Complete');
    plan.observationEnd = '2026-11-14T20:00:00Z';
    expect(migrationGates(plan, now)[3]).toBe(true);
    plan.tables[0].freshness = 'unknown';
    expect(migrationGates(plan, now)[3]).toBe(false);
  });

  it('rejects stale preflight, future checks, and pre-upgrade status evidence', () => {
    const plan = complete();
    plan.preflightAt = '2026-11-13T17:30:00Z';
    expect(migrationGates(plan, now)[2]).toBe(false);
    plan.preflightAt = '2026-11-13T16:00:00Z';
    plan.versionCheckedAt = '2026-11-13T16:30:00Z';
    expect(migrationGates(plan, now)[3]).toBe(false);
    plan.versionCheckedAt = '2026-11-14T16:00:00Z';
    expect(migrationGates(plan, now)[0]).toBe(false);
  });

  it('supports synchronous completion without inventing an operation ID', () => {
    const plan = complete();
    plan.operationId = '';
    expect(migrationGates(plan, now)[2]).toBe(false);
    plan.operationMode = 'Synchronous';
    expect(migrationGates(plan, now)[2]).toBe(true);
  });
});

describe('evidence inventory', () => {
  it('imports saved discovery paths without executing source or guessing result schemas', () => {
    const path = '/workspaces/17e76960-6fa5-4347-8144-ba23bda1f79e/sqlEndpoints/df7ad3c9-412a-41a0-97a8-09fd591bc241';
    const notebook = { cells: [
      { source: [path], outputs: [] },
      { outputs: [{ text: [path, '\n', path] }] },
    ] };
    expect(parseNotebookDiscovery(JSON.stringify(notebook))).toEqual([{
      workspaceId: '17e76960-6fa5-4347-8144-ba23bda1f79e', endpointId: 'df7ad3c9-412a-41a0-97a8-09fd591bc241',
    }]);
    expect(() => parseNotebookDiscovery(JSON.stringify({ cells: [{ source: [path] }] }))).toThrow('No SQL endpoint paths');
  });

  it('preserves existing evidence and treats newly required tables as unchecked', () => {
    const existing = complete().tables;
    const result = reconcileTables('dbo.required\n dbo.added \ndbo.added\n', existing);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe(existing[0]);
    expect(result[1].readiness).toBe('unknown');
    expect(() => reconcileTables(' \n', existing)).toThrow('at least one');
  });

  it('rejects malformed or duplicate evidence rather than treating it as success', () => {
    const plan = complete();
    expect(parsePlan(JSON.stringify(plan))).toEqual(plan);
    expect(() => parsePlan(JSON.stringify({ ...plan, version: 'latest' }))).toThrow('Invalid');
    expect(() => parsePlan(JSON.stringify({ ...plan, tables: [plan.tables[0], plan.tables[0]] }))).toThrow('duplicate');
    expect(() => parsePlan(JSON.stringify({ ...plan, pipelinesTested: 'yes' }))).toThrow('Invalid migration field');
    const legacy = { ...plan };
    delete legacy.kind;
    delete legacy.workspaceName;
    expect(parsePlan(JSON.stringify(legacy))).toEqual(legacy);
    expect(() => parsePlan(JSON.stringify({ ...plan, kind: 'other' }))).toThrow('Invalid registration type');
  });
});
