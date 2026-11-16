import { entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', {
  policy: (claims, record) => claims.sub.eq(record.owner_id),
})
export class MigrationRecord {
  @uuid() id!: string;
  @text({ max: 200 }) name!: string;
  @uuid({ optional: true }) workspaceId?: string;
  @uuid({ optional: true }) endpointId?: string;
  @text({ max: 20, optional: true }) kind?: string;
  @text({ max: 10, optional: true }) mode?: string;
  @uuid() snapshotId!: string;
  @int() chunkCount!: number;
  @text({ max: 40 }) updatedAt!: string;
  @text({ max: 200 }) owner_id!: string;
}
