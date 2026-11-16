import type { AssessedTable } from '../../shared/src/assessment.js';

export interface AssessmentContract {
  versionPath: readonly string[];
  tablesPath: readonly string[];
  tableNamePath: readonly string[];
  readinessPath: readonly string[];
  readyValues: readonly (string | boolean)[];
  blockedValues: readonly (string | boolean)[];
  findingPath?: readonly string[];
}

// The supplied notebooks and public specifications do not define these response fields.
// Configure only after the API owner confirms the success payload and readiness semantics.
export const metadataSyncContract: AssessmentContract | null = null;

function at(value: unknown, path: readonly string[]): unknown {
  for (const key of path) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) throw new Error('A configured response field is missing.');
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

export function mapVersion(body: unknown, contract: AssessmentContract): 'V1' | 'V2' {
  const value = at(body, contract.versionPath);
  if (value !== 'V1' && value !== 'V2') throw new Error('The configured endpoint version is not V1 or V2.');
  return value;
}

export function mapTables(body: unknown, contract: AssessmentContract): AssessedTable[] {
  const rows = at(body, contract.tablesPath);
  if (!Array.isArray(rows) || rows.length > 500) throw new Error('The configured table results are invalid or exceed the 500-table evidence limit.');
  const names = new Set<string>();
  return rows.map(row => {
    const name = at(row, contract.tableNamePath);
    const value = at(row, contract.readinessPath);
    if (typeof name !== 'string' || !name.trim() || name.length > 256 || names.has(name)) throw new Error('A table name is invalid or duplicated.');
    names.add(name);
    const ready = contract.readyValues.some(item => item === value);
    const blocked = contract.blockedValues.some(item => item === value);
    if (ready && blocked) throw new Error('The readiness mapping is ambiguous.');
    const finding = contract.findingPath ? at(row, contract.findingPath) : '';
    if (typeof finding !== 'string' || finding.length > 1000) throw new Error('The configured table finding is invalid.');
    return { name, readiness: ready ? 'pass' : blocked ? 'fail' : 'unknown',
      finding: ready || blocked ? finding : 'Unrecognized readiness value. Review the response contract before accepting this table.' };
  });
}
