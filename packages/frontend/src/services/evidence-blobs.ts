import { getRayfinClient } from '@/lib/rayfin-client';

export async function collectPages<T>(load: (cursor?: string) => Promise<{
  items: T[]; hasNextPage: boolean; endCursor?: string | null;
}>, maxRows = 100_000): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 1000; page++) {
    const result = await load(cursor);
    rows.push(...result.items);
    if (rows.length > maxRows) throw new Error('Saved collection exceeds its supported size. Results are incomplete.');
    if (!result.hasNextPage) return rows;
    if (!result.endCursor || seen.has(result.endCursor)) throw new Error('Saved inventory pagination did not advance.');
    cursor = result.endCursor;
    seen.add(cursor);
  }
  throw new Error('Saved inventory exceeds 1,000 data pages. Results are incomplete.');
}

export async function contentHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function stableId(key: string): Promise<string> {
  const hash = await contentHash(key);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function chunksFor(recordId: string, snapshotId: string) {
  const client = await getRayfinClient();
  return collectPages(cursor => {
    let query = client.data.EvidenceChunk.select(['id', 'recordId', 'snapshotId', 'ordinal', 'content', 'owner_id'])
      .where({ recordId: { eq: recordId }, snapshotId: { eq: snapshotId } }).orderBy({ ordinal: 'asc' }).first(100);
    if (cursor) query = query.after(cursor);
    return query.executePaginated();
  }, 1000);
}

export async function readSnapshot(recordId: string, snapshotId: string, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error('Evidence snapshot has an invalid chunk count.');
  const chunks = await chunksFor(recordId, snapshotId);
  if (chunks.length !== count || chunks.some((chunk, index) => chunk.ordinal !== index)) {
    throw new Error('Evidence snapshot is incomplete. Do not infer migration or discovery success.');
  }
  return chunks.map(chunk => chunk.content).join('');
}

export async function readSnapshots(references: { id: string; snapshotId: string; chunkCount: number }[]) {
  const client = await getRayfinClient();
  const output = new Map<string, string>();
  for (let offset = 0; offset < references.length; offset += 100) {
    const batch = references.slice(offset, offset + 100);
    if (batch.some(row => !Number.isInteger(row.chunkCount) || row.chunkCount < 1 || row.chunkCount > 1000)) {
      throw new Error('Saved inventory contains an invalid chunk count.');
    }
    const chunks = await collectPages(cursor => {
      let query = client.data.EvidenceChunk.select(['id', 'recordId', 'snapshotId', 'ordinal', 'content', 'owner_id'])
        .where({ or: batch.map(row => ({ recordId: { eq: row.id }, snapshotId: { eq: row.snapshotId } })) })
        .orderBy({ id: 'asc' }).first(100);
      if (cursor) query = query.after(cursor);
      return query.executePaginated();
    });
    const grouped = new Map<string, typeof chunks>();
    for (const chunk of chunks) {
      const group = grouped.get(chunk.recordId);
      if (group) group.push(chunk); else grouped.set(chunk.recordId, [chunk]);
    }
    for (const reference of batch) {
      const saved = (grouped.get(reference.id) ?? []).sort((a, b) => a.ordinal - b.ordinal);
      if (saved.length !== reference.chunkCount || saved.some((chunk, ordinal) => chunk.ordinal !== ordinal || chunk.snapshotId !== reference.snapshotId)) {
        throw new Error('Saved inventory snapshot is incomplete. Do not infer discovery success.');
      }
      output.set(reference.id, saved.map(chunk => chunk.content).join(''));
    }
  }
  return output;
}

export async function writeSnapshot(recordId: string, snapshotId: string, text: string, owner_id: string) {
  if (text.length > 4_000_000) throw new Error('Discovery document exceeds 4 MB. Narrow the discovery scope.');
  const client = await getRayfinClient();
  const existing = new Map((await chunksFor(recordId, snapshotId)).map(chunk => [chunk.ordinal, chunk]));
  const chunks = text.match(/[\s\S]{1,4000}/g) ?? [];
  if (existing.size > chunks.length || [...existing.keys()].some(ordinal => ordinal < 0 || ordinal >= chunks.length)) {
    throw new Error('Saved discovery contains unexpected chunks. Investigate before retrying.');
  }
  for (const [ordinal, content] of chunks.entries()) {
    const previous = existing.get(ordinal);
    if (previous && previous.content !== content) throw new Error('Saved discovery content does not match its version. Investigate before retrying.');
    if (!previous) await client.data.EvidenceChunk.create({
      id: await stableId(`${recordId}/${snapshotId}/${ordinal}`), recordId, snapshotId, ordinal, content, owner_id,
    });
  }
  return chunks.length;
}
