import { describe, expect, it } from 'vitest';
import { createAppRelease } from '../../release.config';

describe('build-time release identity', () => {
  it('accepts cross-year release weeks and revisions, while giving separate builds distinct identifiers', () => {
    const source = { version: '2026.12.28-r2', releasedAt: '2027-01-03', notes: ['A reviewed revision.'] };
    const first = createAppRelease(source);
    const second = createAppRelease(source);
    expect(first.version).toBe(source.version);
    expect(first.buildId).not.toBe(second.buildId);
  });

  it.each([
    { version: '2026.11.17', releasedAt: '2026-11-17', notes: ['Notes'] },
    { version: '2026.02.30', releasedAt: '2026-03-02', notes: ['Notes'] },
    { version: '2026.11.16', releasedAt: '2026-11-23', notes: ['Notes'] },
    { version: '2026.11.16', releasedAt: '2026-11-15', notes: ['Notes'] },
    { version: '2026.11.16', releasedAt: '2026-11-16', notes: [' '] },
  ])('rejects invalid release metadata before bundling: %j', source => {
    expect(() => createAppRelease(source)).toThrow(/App release/);
  });
});
