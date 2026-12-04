/**
 * Browser-safe contracts shared by the data registration package and frontend.
 *
 * Keep each record shape aligned with its decorated runtime entity in
 * `@rayfin-app/data`. This package must stay isomorphic, so do not import the
 * decorated classes here.
 */
export type {
  FabricTag, FabricWorkspace, FabricEndpoint, FabricCapacity, DiscoveryError,
  WorkspacePage, EndpointPage, CapacityPage, FabricDomain, DomainPage,
  AuditedDiscoveryPage,
} from './discovery.js';
export type { DiscoveryAuditData, DiscoveryCoverage, DiscoveryEvent, DiscoveryEventKind, DiscoverySeverity, DiscoveryStage } from './discovery-audit.js';
export { parseDiscoveryAuditData } from './discovery-audit.js';
export { contentHash, stableId } from './hashing.js';
import type { DiscoveryEvent } from './discovery-audit.js';
export type { AssessmentKind, AssessmentState, AssessmentAttempt, AssessedTable, AssessmentResult } from './assessment.js';
export type { MetadataSyncStatus, MetadataSyncPreflight, MetadataSyncPreflightBlocker, MetadataSyncUpgrade } from './assessment.js';
export { assertAssessmentAttempt } from './assessment.js';
export { mapVersion, mapPreflight, mapUpgrade, metadataSyncBlockerFinding, metadataSyncMigrationOutcome, metadataSyncTableName, metadataSyncTableLimit, metadataSyncTableNameLimit } from './metadata-sync.js';

export interface MigrationRecord {
  id: string;
  name: string;
  workspaceId: string | null;
  endpointId: string | null;
  kind?: string | null;
  mode?: string | null;
  snapshotId: string;
  chunkCount: number;
  updatedAt: string;
  owner_id: string;
}

export interface EvidenceChunk {
  id: string;
  recordId: string;
  snapshotId: string;
  ordinal: number;
  content: string;
  owner_id: string;
}

export interface DiscoveryRun {
  id: string;
  scope: string;
  target: string;
  registrationId: string | null;
  workspaceId: string | null;
  resolvedEndpointId: string | null;
  status: string;
  queuedAt: string;
  startedAt: string;
  finishedAt: string;
  message: string;
  scannedWorkspaces: number;
  totalWorkspaces: number;
  workspaceCount: number;
  endpointCount: number;
  workspaceFailures: number;
  added: number;
  changed: number;
  unchanged: number;
  snapshotId: string | null;
  chunkCount: number;
  owner_id: string;
  archivedAt?: string | null;
}

export interface DiscoveryIssue {
  id: string;
  kind: string;
  resourceId: string;
  area: string;
  code: string;
  message: string;
  affectedItems: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastRunId: string | null;
  acknowledgedAt: string;
  resolvedAt: string;
  userResolvedAt?: string | null;
  resolutionNote?: string | null;
  owner_id: string;
}

export interface InventoryWorkspace {
  id: string;
  workspaceId: string;
  snapshotId: string;
  chunkCount: number;
  contentHash: string;
  firstRunId: string;
  lastRunId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  changedAt: string;
  endpointCount: number;
  owner_id: string;
}

export type UniversalAppSchema = {
  MigrationRecord: MigrationRecord;
  EvidenceChunk: EvidenceChunk;
  DiscoveryRun: DiscoveryRun;
  InventoryWorkspace: InventoryWorkspace;
  DiscoveryIssue: DiscoveryIssue;
  DiscoveryEvent: DiscoveryEvent;
};
