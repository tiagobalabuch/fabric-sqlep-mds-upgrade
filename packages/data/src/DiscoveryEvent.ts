import { entity, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*')
export class DiscoveryEvent {
  @uuid() id!: string;
  @uuid() runId!: string;
  @uuid() correlationId!: string;
  @text({ max: 20 }) kind!: string;
  @text({ max: 20 }) stage!: string;
  @text({ max: 60 }) action!: string;
  @text({ max: 40 }) at!: string;
  @text({ max: 20 }) severity!: string;
  @text({ max: 200 }) title!: string;
  @uuid({ optional: true }) workspaceId?: string;
  @text({ max: 4000 }) data!: string;
  @text({ max: 200 }) owner_id!: string;
}
