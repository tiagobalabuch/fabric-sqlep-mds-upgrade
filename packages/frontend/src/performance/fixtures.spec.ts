import { describe, expect, it } from 'vitest';
import { createPerformanceFixture, fixtureDocument } from './fixtures';
import { parseDocument } from '../services/migration-store';
import { historyActivities } from '@/lib/migration-history';
import { getRayfinClient } from './blocked-client';

describe('isolated performance fixtures', () => {
  it('creates consistent, unique typical and 3x datasets with valid saved evidence', () => {
    for (const [size, multiplier] of [['typical', 1], ['large', 3]] as const) {
      const fixture = createPerformanceFixture(size);
      expect(fixture.snapshot.workspaces).toHaveLength(50 * multiplier);
      expect(fixture.records).toHaveLength(500 * multiplier);
      expect(new Set(fixture.records.map(record => record.endpointId)).size).toBe(fixture.records.length);
      expect(fixture.events).toHaveLength(200 * multiplier);
      const documents = fixture.records.map(record => parseDocument(JSON.stringify(fixtureDocument(record))));
      expect(new Set(documents.map(document => document.plan.version))).toEqual(new Set(['Unknown', 'V1', 'V2']));
      const document = parseDocument(JSON.stringify({ plan: documents[0].plan, events: fixture.events }));
      const activities = historyActivities(document.events);
      expect(activities).toHaveLength(fixture.events.length);
      expect(new Set(activities.map(activity => activity.state))).toEqual(new Set(['Succeeded', 'Failed', 'Pending', 'Unavailable', 'Unknown']));
      expect(fixture.records.every(record => fixture.snapshot.workspaces.some(item =>
        item.workspace.id === record.workspaceId && item.endpoints.some(endpoint => endpoint.id === record.endpointId)))).toBe(true);
    }
  });

  it('rejects non-fixture evidence and refuses to create a backend client', async () => {
    const record = createPerformanceFixture('typical').records[0];
    expect(() => fixtureDocument({ ...record, id: 'real-record' })).toThrow('unknown synthetic');
    await expect(getRayfinClient()).rejects.toThrow('backend access is disabled');
  });
});
