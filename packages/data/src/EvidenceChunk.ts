import { entity, int, role, text, uuid } from '@microsoft/rayfin-core';

@entity()
@role('authenticated', '*', {
  policy: (claims, chunk) => claims.sub.eq(chunk.owner_id),
})
export class EvidenceChunk {
  @uuid() id!: string;
  @uuid() recordId!: string;
  @uuid() snapshotId!: string;
  @int() ordinal!: number;
  @text({ max: 4000 }) content!: string;
  @text({ max: 200 }) owner_id!: string;
}
