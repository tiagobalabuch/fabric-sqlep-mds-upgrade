export const metadataSyncDocumentation = 'https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync';
export const metadataSyncMonitoringDocumentation = 'https://learn.microsoft.com/en-us/sql/relational-databases/system-dynamic-management-objects/sys-dm-db-external-tables-log-status-transact-sql?view=fabric-sqldb';

export const guideResources = [
  { label: 'Workspace enablement', category: 'Settings', description: 'Verify creation defaults before creating SQL endpoints.', url: `${metadataSyncDocumentation}#enable-new-metadata-sync` },
  { label: 'Metadata sync migration', category: 'Migration', description: 'Review current prerequisites and supported upgrade guidance.', url: metadataSyncDocumentation },
  { label: 'Synchronization DMV', category: 'DMV', description: 'Inspect synchronization observations after upgrading.', url: metadataSyncMonitoringDocumentation },
  { label: 'Targeted metadata refresh', category: 'API', description: 'Confirm the current request schema when explicit refresh is still needed.', url: 'https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/refresh-sql-endpoint-metadata' },
  { label: 'Column mapping removal', category: 'Databricks', description: 'Review runtime-specific removal requirements and consequences.', url: 'https://learn.microsoft.com/azure/databricks/tables/features/column-mapping#remove-column-mapping' },
] as const;

export const preflightBlockers = [
  {
    id: 'multipart-checkpoints', title: 'Multipart checkpoints',
    summary: 'Preflight may flag a checkpoint format that is not ready for the new sync engine.',
    recognize: 'Review the table result for an explicit multipart checkpoint finding. Do not infer readiness from endpoint version or discovery.',
    approach: 'Use the managing runtime and reviewed remediation notebook to evaluate a supported move to single-part classic or V2 checkpoints.',
    precautions: 'Coordinate concurrent writers and checkpoint creation. Confirm runtime compatibility, dependencies, and a recovery procedure before changing the table.',
    reference: metadataSyncDocumentation, referenceLabel: 'Review metadata sync prerequisites',
  },
  {
    id: 'checkpoint-commit-count', title: 'More than 1,000 commits since the last checkpoint',
    summary: 'The threshold concerns commit count, not checkpoint or data-file size.',
    recognize: 'Review the preflight table finding for commits since the last checkpoint. A large file, or a guessed log size, does not establish this blocker.',
    approach: 'Consider creating a fresh checkpoint using a procedure supported by the managing runtime, then reassess the table.',
    precautions: 'Coordinate checkpoint work with ingestion and concurrent writers. Retain the table identity, previous assessment, and recovery reference; do not delete transaction logs as a shortcut.',
    reference: metadataSyncDocumentation, referenceLabel: 'Review metadata sync prerequisites',
  },
  {
    id: 'column-mapping-id', title: 'Column mapping by ID',
    summary: 'ID-based column mapping requires careful, runtime-supported remediation.',
    recognize: 'Review the table result for column mapping by ID. Do not treat all column mapping modes as the same finding.',
    approach: "Evaluate the managing runtime's supported route to none or name. For Databricks-managed tables, review its documented column mapping removal procedure.",
    precautions: 'A direct table-property edit is not universally safe. Remediation can involve rewriting files or pausing writers. Review runtime compatibility, downstream dependencies, and recovery before making changes.',
    reference: guideResources[4].url, referenceLabel: 'Review Databricks column mapping removal',
  },
] as const;

export type PreflightBlockerId = typeof preflightBlockers[number]['id'];

export function preflightRemediationTarget(finding: string): PreflightBlockerId | 'guide-blockers' {
  if (/multi[\s-]?part.*checkpoint|checkpoint.*multi[\s-]?part/i.test(finding)) return 'multipart-checkpoints';
  if (/column[\s_-]*mapping.*\b(?:by[\s_-]*)?id\b/i.test(finding)) return 'column-mapping-id';
  if (/\b(?:1,?000|thousand)\b.*commits?|commits?.*\b(?:1,?000|thousand)\b/i.test(finding)) return 'checkpoint-commit-count';
  return 'guide-blockers';
}
