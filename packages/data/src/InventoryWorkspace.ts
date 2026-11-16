import { entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', { policy: (claims, row) => claims.sub.eq(row.owner_id) })
export class InventoryWorkspace {
  @uuid() id!: string;
  @uuid() workspaceId!: string;
  @uuid() snapshotId!: string;
  @int() chunkCount!: number;
  @text({ max: 64 }) contentHash!: string;
  @uuid() firstRunId!: string;
  @uuid() lastRunId!: string;
  @text({ max: 40 }) firstSeenAt!: string;
  @text({ max: 40 }) lastSeenAt!: string;
  @text({ max: 40 }) changedAt!: string;
  @int() endpointCount!: number;
  @text({ max: 200 }) owner_id!: string;
}
