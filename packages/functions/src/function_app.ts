import { AudienceType, UserDataFunctions, type RayfinContext } from '@microsoft/fabric-user-data-functions';
import type { UniversalAppSchema } from '@rayfin-app/shared';
// Rayfin typegen expands source DTOs but preserves unresolved names from declaration files.
import type { CapacityPage, EndpointPage, WorkspacePage, DomainPage, AuditedDiscoveryPage } from '../../shared/src/discovery.js';
import type { AssessmentResult } from '../../shared/src/assessment.js';
import { createDiscovery } from './discovery.js';
import { createAssessment } from './assessment.js';
import { discoverAuditedPage } from './discovery-audit.js';

const udf = new UserDataFunctions();

udf.func(
  'discoverInventoryPage',
  async (runId: string, callId: string, operation: 'workspaces' | 'endpoints' | 'capacities' | 'domains',
    workspaceId: string, continuationToken: string, pageNumber: number,
    ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<AuditedDiscoveryPage> =>
    discoverAuditedPage(ctx.getDataClient(), () => ctx.Tokens.Fabric, { runId, callId, operation, workspaceId, continuationToken, pageNumber }),
  []
);

udf.func(
  'discoverWorkspaces',
  async (continuationToken: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<WorkspacePage> =>
    createDiscovery(() => ctx.Tokens.Fabric).workspaces(continuationToken),
  []
);

udf.func(
  'discoverEndpoints',
  async (workspaceId: string, continuationToken: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<EndpointPage> =>
    createDiscovery(() => ctx.Tokens.Fabric).endpoints(workspaceId, continuationToken),
  []
);

udf.func(
  'discoverCapacities',
  async (continuationToken: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<CapacityPage> =>
    createDiscovery(() => ctx.Tokens.Fabric).capacities(continuationToken),
  []
);

udf.func(
  'discoverDomains',
  async (continuationToken: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<DomainPage> =>
    createDiscovery(() => ctx.Tokens.Fabric).domains(continuationToken),
  []
);

udf.func(
  'checkMetadataSyncVersion',
  async (workspaceId: string, endpointId: string, operationId: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<AssessmentResult> =>
    createAssessment(() => ctx.Tokens.Fabric)(workspaceId, endpointId, 'version', operationId),
  []
);

udf.func(
  'runMetadataSyncPreflight',
  async (workspaceId: string, endpointId: string, operationId: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<AssessmentResult> =>
    createAssessment(() => ctx.Tokens.Fabric)(workspaceId, endpointId, 'preflight', operationId),
  []
);

udf.func(
  'upgradeMetadataSync',
  async (workspaceId: string, endpointId: string, operationId: string, ctx: RayfinContext<UniversalAppSchema, AudienceType.Fabric>): Promise<AssessmentResult> =>
    createAssessment(() => ctx.Tokens.Fabric)(workspaceId, endpointId, 'upgrade', operationId),
  []
);
