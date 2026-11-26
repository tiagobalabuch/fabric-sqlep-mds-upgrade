import type { MetadataSyncPreflight, MetadataSyncPreflightBlocker, MetadataSyncStatus, MetadataSyncTableError, MetadataSyncUpgrade } from './assessment.js';

export const metadataSyncTableLimit = 5000;
export const metadataSyncTableNameLimit = 517;

export function metadataSyncTableName(table: { schema: string; tableName: string }): string {
  const quote = (part: string) => /^[A-Za-z_][A-Za-z_0-9]*$/.test(part) ? part : `[${part.replaceAll(']', ']]')}]`;
  return `${quote(table.schema)}.${quote(table.tableName)}`;
}

export function metadataSyncBlockerFinding(blocker: MetadataSyncPreflightBlocker): string {
  if (blocker.correctiveAction !== undefined) return blocker.correctiveAction;
  if (blocker.error) return blocker.error.message;
  throw new Error('The blocker has no corrective action or error message.');
}

export function metadataSyncMigrationOutcome(value: string): 'Succeeded' | 'PartiallySucceeded' | 'Failed' | 'Unknown' {
  switch (value.toLowerCase()) {
    case 'succeeded': return 'Succeeded';
    case 'partiallysucceeded': return 'PartiallySucceeded';
    case 'failed': return 'Failed';
    default: return 'Unknown';
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a response object.');
  return value as Record<string, unknown>;
}

function text(value: unknown, limit = 1000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit) throw new Error('Invalid response text.');
  return value;
}

function version(value: unknown): 'V1' | 'V2' {
  if (value !== 'V1' && value !== 'V2') throw new Error('Unrecognized sync architecture version.');
  return value;
}

function timestamp(value: unknown): string {
  const date = text(value, 40);
  if (!/^\d{4}-\d{2}-\d{2}T.*Z$/.test(date) || !Number.isFinite(Date.parse(date))) throw new Error('Invalid UTC timestamp.');
  return date;
}

function rows(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > metadataSyncTableLimit) throw new Error('Table evidence exceeds the supported 5,000-row limit or is missing.');
  return value;
}

function identity(row: Record<string, unknown>) {
  const schema = text(row.schema, 128), tableName = text(row.tableName, 128);
  return { schema, tableName };
}

function unique<T extends { schema: string; tableName: string }>(values: T[]): T[] {
  const keys = values.map(value => JSON.stringify([value.schema, value.tableName]));
  if (new Set(keys).size !== values.length) throw new Error('Duplicate table identities.');
  return values;
}

function error(value: unknown): MetadataSyncTableError {
  const row = object(value);
  return { errorCode: text(row.errorCode, 100), message: text(row.message) };
}

export function mapVersion(body: unknown): MetadataSyncStatus {
  const row = object(body);
  const attempt = row.lastMigrationAttempt == null ? null : object(row.lastMigrationAttempt);
  return {
    syncArchitectureVersion: version(row.syncArchitectureVersion),
    itemMigrationDirection: row.itemMigrationDirection == null ? null : text(row.itemMigrationDirection, 100),
    tableFailures: unique(rows(row.tableFailures).map(value => {
      const failure = object(value);
      return { ...identity(failure), error: error(failure.error) };
    })),
    lastMigrationAttempt: attempt ? {
      sourceSyncArchitectureVersion: version(attempt.sourceSyncArchitectureVersion === undefined ? attempt.sourceVersion : attempt.sourceSyncArchitectureVersion),
      targetSyncArchitectureVersion: version(attempt.targetSyncArchitectureVersion === undefined ? attempt.targetVersion : attempt.targetSyncArchitectureVersion),
      itemMigrationStatus: text(attempt.itemMigrationStatus === undefined ? attempt.status : attempt.itemMigrationStatus, 100),
      completedDateTime: timestamp(attempt.completedDateTime === undefined ? attempt.completedAt : attempt.completedDateTime),
    } : null,
  };
}

export function mapPreflight(body: unknown): MetadataSyncPreflight {
  const row = object(body);
  const evaluated = row.evaluatedTableCount, eligible = row.eligibleTableCount;
  if (!Number.isSafeInteger(evaluated) || !Number.isSafeInteger(eligible)
    || Number(evaluated) < 0 || Number(evaluated) > 2147483647 || Number(eligible) < 0 || Number(eligible) > Number(evaluated)) {
    throw new Error('Invalid table eligibility counts.');
  }
  const blockers = unique(rows(row.blockers).map((value): MetadataSyncPreflightBlocker => {
    const blocker = object(value);
    const table = identity(blocker);
    const failure = blocker.error === undefined ? undefined : error(blocker.error);
    if (blocker.correctiveAction !== undefined) return { ...table, correctiveAction: text(blocker.correctiveAction),
      ...(failure ? { error: failure } : {}) };
    if (failure) return { ...table, error: failure };
    throw new Error('The blocker has no corrective action or error.');
  }));
  if (blockers.length > Number(evaluated) || (blockers.length > 0 && evaluated === eligible)) throw new Error('Inconsistent blocker counts.');
  return { evaluatedTableCount: Number(evaluated), eligibleTableCount: Number(eligible), blockers };
}

export function mapUpgrade(body: unknown): MetadataSyncUpgrade {
  const row = object(body);
  const result: MetadataSyncUpgrade = {
    syncArchitectureVersion: version(row.syncArchitectureVersion),
    itemMigrationStatus: text(row.itemMigrationStatus, 100),
    tableStatuses: unique(rows(row.tableStatuses).map(value => {
      const table = object(value);
      return { ...identity(table), syncArchitectureVersion: table.syncArchitectureVersion === 'V1' || table.syncArchitectureVersion === 'V2'
        ? table.syncArchitectureVersion : 'Unknown',
      lastSuccessfulSyncDateTime: table.lastSuccessfulSyncDateTime == null ? null : timestamp(table.lastSuccessfulSyncDateTime),
      error: table.error == null ? null : error(table.error) };
    })),
  };
  if (metadataSyncMigrationOutcome(result.itemMigrationStatus) === 'Succeeded' && (result.syncArchitectureVersion !== 'V2'
    || result.tableStatuses.some(table => table.syncArchitectureVersion !== 'V2' || table.error))) {
    throw new Error('Successful migration contradicts table outcomes.');
  }
  return result;
}
