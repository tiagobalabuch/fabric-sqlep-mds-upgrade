import type { MigrationRecord } from '@rayfin-app/shared';
import type { DiscoverySnapshot } from '@/services/fabric-discovery';
import { initialPlan, type MigrationEvent } from '@/lib/migration';
import type { HistoryContext } from '@/lib/migration-history';
import type { MigrationDocument } from '@/services/migration-store';

export type DatasetSize = 'typical' | 'large';
export const datasetSizes = {
  typical: { workspaces: 50, endpointsPerWorkspace: 10, historyEntries: 200 },
  large: { workspaces: 150, endpointsPerWorkspace: 10, historyEntries: 600 },
} as const;
export const fixtureStamp = '2026-12-01T10:00:00.000Z';
const id = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`;

export function fixtureDocument(record: MigrationRecord): MigrationDocument {
  if (!record.id.startsWith('synthetic-') || !record.endpointId || !record.workspaceId) {
    throw new Error('Performance lab: unknown synthetic migration record.');
  }
  const version = Number(record.endpointId.slice(-12)) % 3;
  return {
    plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId,
      version: version === 0 ? 'Unknown' : version === 1 ? 'V1' : 'V2',
      versionCheckedAt: version === 0 ? '' : fixtureStamp,
      versionEvidence: version === 0 ? '' : 'Synthetic saved observation; not a Fabric response.',
      tables: [] },
    events: [],
  };
}

export function createPerformanceFixture(size: DatasetSize) {
  const shape = datasetSizes[size];
  const records: MigrationRecord[] = [];
  const snapshot: DiscoverySnapshot = {
    startedAt: fixtureStamp, completedAt: fixtureStamp, workspaceErrors: [],
    scannedWorkspaces: shape.workspaces, totalWorkspaces: shape.workspaces,
    workspaces: Array.from({ length: shape.workspaces }, (_, workspaceIndex) => {
      const workspaceId = id(workspaceIndex + 1);
      const capacityIndex = workspaceIndex % 5;
      const domainIndex = workspaceIndex % 4;
      const domain = { id: id(800000 + domainIndex), displayName: `Synthetic domain ${domainIndex + 1}`,
        description: 'Synthetic domain.', parentDomainId: null };
      return {
        workspace: { id: workspaceId, displayName: `Synthetic workspace ${String(workspaceIndex + 1).padStart(3, '0')}`,
          description: 'Generated locally for performance testing only.', type: 'Workspace',
          capacityId: id(900000 + capacityIndex), capacityRegion: 'West US 3', domainId: domain.id,
          tags: [{ id: id(700000 + workspaceIndex % 2), displayName: workspaceIndex % 2 ? 'Synthetic production' : 'Synthetic development' }] },
        endpoints: Array.from({ length: shape.endpointsPerWorkspace }, (_, endpointIndex) => {
          const endpointId = id(10000 + workspaceIndex * shape.endpointsPerWorkspace + endpointIndex);
          const displayName = `Synthetic endpoint ${workspaceIndex + 1}-${endpointIndex + 1}${endpointIndex === 0 ? ' with a deliberately long analytics reporting name' : ''}`;
          records.push({ id: `synthetic-${endpointId}`, name: displayName, workspaceId, endpointId, kind: 'endpoint',
            mode: 'auto', snapshotId: `synthetic-snapshot-${endpointId}`, chunkCount: 1, updatedAt: fixtureStamp, owner_id: 'synthetic-owner' });
          return { id: endpointId, workspaceId, displayName, description: 'Synthetic SQL endpoint. No live resource exists.', tags: [] };
        }),
        endpointState: 'complete', endpointError: null, capacityError: null, domainError: null, domain,
        domainPath: [domain],
        capacity: { id: id(900000 + capacityIndex), displayName: `Synthetic capacity ${capacityIndex + 1}`,
          sku: 'F64', region: 'West US 3', state: 'Active' },
      };
    }),
  };
  const context: HistoryContext = { name: records[0].name, kind: 'endpoint', workspaceId: id(1), endpointId: id(10000) };
  const states = ['Succeeded', 'Failed', 'Pending', 'Unavailable', 'Unknown'] as const;
  const events: MigrationEvent[] = Array.from({ length: shape.historyEntries }, (_, index) => {
    const at = new Date(Date.parse(fixtureStamp) - index * 3600000).toISOString();
    const state = states[index % states.length];
    const kind = index % 2 ? 'preflight' : 'version';
    return {
      at, action: `${kind === 'version' ? 'Version check' : 'Preflight assessment'}: ${state}`,
      detail: `Synthetic saved event ${index + 1}. Generated evidence only; no Fabric request occurred.`,
      assessment: { correlationId: id(500000 + index), phase: 'result',
        ...(kind === 'version' && state === 'Succeeded' ? { version: 'V1' as const } : {}),
        attempt: { kind, state, workspaceId: context.workspaceId, endpointId: context.endpointId,
          requestedAt: at, observedAt: at, httpStatus: state === 'Failed' ? 403 : state === 'Pending' ? 202 : state === 'Unavailable' ? 404 : state === 'Unknown' ? null : 200,
          requestId: null, operationId: state === 'Pending' ? id(600000 + index) : null,
          retryAfterSeconds: null, message: 'Synthetic recorded outcome.' } },
    };
  });
  return { snapshot, records, events, context };
}
