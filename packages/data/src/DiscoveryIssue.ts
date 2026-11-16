import { entity, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', { policy: (claims, row) => claims.sub.eq(row.owner_id) })
export class DiscoveryIssue {
  @uuid() id!: string;
  @text({ max: 30 }) kind!: string;
  @text({ max: 200 }) resourceId!: string;
  @text({ max: 200 }) area!: string;
  @text({ max: 200 }) code!: string;
  @text({ max: 4000 }) message!: string;
  @text() affectedItems!: string;
  @text({ max: 40 }) firstSeenAt!: string;
  @text({ max: 40 }) lastSeenAt!: string;
  @uuid({ optional: true }) lastRunId?: string;
  @text({ max: 40 }) acknowledgedAt!: string;
  @text({ max: 40 }) resolvedAt!: string;
  @text({ max: 40, optional: true }) userResolvedAt?: string;
  @text({ max: 1000, optional: true }) resolutionNote?: string;
  @text({ max: 200 }) owner_id!: string;
}
