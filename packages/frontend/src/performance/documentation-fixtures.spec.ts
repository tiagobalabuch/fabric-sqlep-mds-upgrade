import { describe, expect, it } from 'vitest';
import { parseDiscoveryAuditData } from '@rayfin-app/shared';
import { automaticAssessment, canUpgrade, migrationGates, migrationStatus } from '@/lib/migration';
import { parseDocument } from '../services/migration-store';
import { auditEvents, documents, records, runs } from './documentation-fixtures';
import { getRayfinClient, loadMigration, operationalAttempts } from './documentation-adapter';

describe('isolated full-app documentation states', () => {
  it('uses parser-valid saved states without triggering automatic assessment work', () => {
    for (const document of documents.values()) {
      expect(parseDocument(JSON.stringify(document))).toEqual(document);
      expect(automaticAssessment(document.plan)).toBeUndefined();
    }
    for (const run of runs) for (const event of auditEvents(run.id)) {
      expect(parseDiscoveryAuditData(JSON.stringify(event.details))).toEqual(event.details);
    }
  });

  it('keeps unchecked, ready, blocked and verified completion distinct', () => {
    const [unchecked, ready, blocked, completed] = records.map(record => documents.get(record.id)!.plan);
    expect(unchecked.versionAttempt).toBeUndefined();
    expect(canUpgrade(unchecked)).toBe(false);
    expect(canUpgrade(ready)).toBe(true);
    expect(blocked.preflightResult?.blockers).toHaveLength(1);
    expect(canUpgrade(blocked)).toBe(false);
    expect(migrationStatus(completed)).toBe('Migration complete');
    expect(migrationGates(completed)[3]).toBe(true);
    expect(canUpgrade(completed)).toBe(false);
  });

  it('rejects unknown records and backend access instead of saving anything', async () => {
    const count = operationalAttempts.length;
    expect(() => getRayfinClient()).toThrow('backend access and writes are disabled');
    expect(operationalAttempts).toHaveLength(count + 1);
    await expect(loadMigration({ ...records[0], id: 'not-a-fixture' })).rejects.toThrow('unknown synthetic migration record');
    const loaded = await loadMigration(records[0]);
    loaded.plan.name = 'Changed locally';
    expect(documents.get(records[0].id)!.plan.name).toBe(records[0].name);
  });
});
