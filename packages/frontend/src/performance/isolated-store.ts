import type { MigrationRecord } from '@rayfin-app/shared';
import { fixtureDocument } from './fixtures';

export * from '../services/migration-store';

export async function loadMigration(record: MigrationRecord) {
  return fixtureDocument(record);
}
