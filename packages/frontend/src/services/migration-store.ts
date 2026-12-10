import type { MigrationRecord } from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import { canRegister, parsePlan, parsePreflightRecovery, type MigrationEvent, type MigrationPlan } from '@/lib/migration';
import { readSnapshot, stableId } from './evidence-blobs';
import { parseAssessmentEvidence } from '@/lib/migration-history';

export interface MigrationDocument {
  plan: MigrationPlan;
  events: MigrationEvent[];
}

export function parseDocument(text: string): MigrationDocument {
  const document: unknown = JSON.parse(text);
  if (!document || typeof document !== 'object' || !('plan' in document) || !('events' in document)) {
    throw new Error('Expected an exported migration document with plan and events.');
  }
  const plan = parsePlan(JSON.stringify(document.plan));
  if (!Array.isArray(document.events)) throw new Error('Invalid activity history.');
  const events: MigrationEvent[] = document.events.map((event: unknown) => {
    if (!event || typeof event !== 'object' || !('at' in event) || typeof event.at !== 'string'
      || !Number.isFinite(Date.parse(event.at)) || !('action' in event) || typeof event.action !== 'string'
      || !('detail' in event) || typeof event.detail !== 'string') throw new Error('Invalid activity entry.');
    const recovery = 'preflightRecovery' in event ? parsePreflightRecovery(event.preflightRecovery) : undefined;
    if (recovery && (recovery.recordedAt !== event.at || recovery.attempt.workspaceId.toLowerCase() !== plan.workspaceId.toLowerCase()
      || recovery.attempt.endpointId.toLowerCase() !== plan.endpointId.toLowerCase())) throw new Error('Recovery history does not belong to this item.');
    return { at: event.at, action: event.action, detail: event.detail,
      ...('assessment' in event ? { assessment: parseAssessmentEvidence(event.assessment) } : {}),
      ...(recovery ? { preflightRecovery: recovery } : {}) };
  });
  return { plan, events };
}

export async function listMigrations(): Promise<MigrationRecord[]> {
  const client = await getRayfinClient();
  const rows: MigrationRecord[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    let query = client.data.MigrationRecord.select([
      'id', 'name', 'workspaceId', 'endpointId', 'kind', 'mode', 'snapshotId', 'chunkCount', 'updatedAt', 'owner_id',
    ]).orderBy({ id: 'asc' }).first(100);
    if (cursor) query = query.after(cursor);
    const page = await query.executePaginated();
    rows.push(...page.items);
    if (!page.hasNextPage) return rows;
    if (!page.endCursor || seen.has(page.endCursor)) throw new Error('Inventory pagination did not advance.');
    cursor = page.endCursor;
    seen.add(cursor);
  } while (rows.length <= 10000);
  throw new Error('Inventory exceeds the 10,000 record safety limit. Narrow the migration scope.');
}

export async function loadMigration(record: MigrationRecord): Promise<MigrationDocument> {
  return parseDocument(await readSnapshot(record.id, record.snapshotId, record.chunkCount));
}

export async function saveMigration(document: MigrationDocument, existing?: MigrationRecord, requireUnchanged = false): Promise<MigrationRecord> {
  const { plan } = document;
  if (!canRegister(plan)) {
    throw new Error('Enter a name or ID for the selected item. Names can contain up to 200 characters; any supplied ID must be a valid GUID.');
  }
  if (existing && ((existing.workspaceId && existing.workspaceId !== plan.workspaceId)
    || (existing.endpointId && existing.endpointId !== plan.endpointId)
    || (existing.kind ?? 'endpoint') !== (plan.kind ?? 'endpoint'))) {
    throw new Error('The saved item type and existing IDs cannot be changed. Register a separate item instead.');
  }
  const text = JSON.stringify(document);
  if (text.length > 1_000_000) throw new Error('Evidence exceeds 1 MB. Keep large API responses outside the app and record a reference.');
  const client = await getRayfinClient();
  const session = client.auth.getSession();
  if (!session.isAuthenticated || !session.user) throw new Error('Sign in before saving migration evidence.');
  async function checkSnapshot() {
    if (!requireUnchanged) return;
    if (!existing) throw new Error('Reload the saved item before retrying an assessment.');
    const page = await client.data.MigrationRecord.select(['id', 'snapshotId'])
      .where({ id: { eq: existing.id } }).first(1).executePaginated();
    const current = page.items[0];
    if (!current || current.id !== existing.id || current.snapshotId !== existing.snapshotId) {
      throw new Error('The saved item changed before the retry could be saved. Reload inventory and review its current attempt before continuing.');
    }
  }
  await checkSnapshot();
  const kind = plan.kind ?? 'endpoint';
  const targetId = kind === 'workspace' ? plan.workspaceId : plan.endpointId;
  const previousTargetId = existing && (kind === 'workspace' ? existing.workspaceId : existing.endpointId);
  if (targetId && !previousTargetId) {
    const duplicate = (await listMigrations()).find(record => record.id !== existing?.id && (record.kind ?? 'endpoint') === kind
      && (kind === 'workspace' ? record.workspaceId : record.endpointId)?.toLowerCase() === targetId.toLowerCase());
    if (duplicate) throw new Error('This Fabric item is already registered. Reload the inventory and open its existing registration. Saved evidence was not changed.');
  }
  const owner_id = session.user.id;
  const id = existing?.id ?? (targetId ? await stableId(`migration/${kind}/${targetId.toLowerCase()}`) : crypto.randomUUID());
  const snapshotId = crypto.randomUUID();
  const chunks = text.match(/[\s\S]{1,4000}/g) ?? [];
  // Publish the snapshot pointer only after every bounded text chunk is durable.
  for (const [ordinal, content] of chunks.entries()) {
    await client.data.EvidenceChunk.create({
      id: crypto.randomUUID(), recordId: id, snapshotId, ordinal, content, owner_id,
    });
  }
  const input = {
    name: plan.name.trim() || (plan.kind === 'workspace' ? plan.workspaceId : plan.endpointId),
    workspaceId: plan.workspaceId || null, endpointId: plan.endpointId || null, kind: plan.kind ?? 'endpoint',
    mode: existing?.mode || plan.mode || 'manual',
    snapshotId, chunkCount: chunks.length, updatedAt: new Date().toISOString(), owner_id,
  };
  await checkSnapshot();
  return existing
    ? client.data.MigrationRecord.update({ id }, input)
    : client.data.MigrationRecord.create({ id, ...input });
}
