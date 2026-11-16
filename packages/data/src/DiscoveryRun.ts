import { entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', { policy: (claims, row) => claims.sub.eq(row.owner_id) })
export class DiscoveryRun {
  @uuid() id!: string;
  @text({ max: 20 }) scope!: string;
  @text({ max: 200 }) target!: string;
  @uuid({ optional: true }) registrationId?: string;
  @uuid({ optional: true }) workspaceId?: string;
  @uuid({ optional: true }) resolvedEndpointId?: string;
  @text({ max: 30 }) status!: string;
  @text({ max: 40 }) queuedAt!: string;
  @text({ max: 40 }) startedAt!: string;
  @text({ max: 40 }) finishedAt!: string;
  @text({ max: 2000 }) message!: string;
  @int() scannedWorkspaces!: number;
  @int() totalWorkspaces!: number;
  @int() workspaceCount!: number;
  @int() endpointCount!: number;
  @int() workspaceFailures!: number;
  @int() added!: number;
  @int() changed!: number;
  @int() unchanged!: number;
  @uuid({ optional: true }) snapshotId?: string;
  @int() chunkCount!: number;
  @text({ max: 200 }) owner_id!: string;
  @text({ max: 40, optional: true }) archivedAt?: string;
}
