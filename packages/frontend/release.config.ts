import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AppRelease } from './src/lib/app-release.ts';

export function createAppRelease(source: unknown): AppRelease {
  if (!source || typeof source !== 'object' || !('version' in source) || typeof source.version !== 'string'
    || !('releasedAt' in source) || typeof source.releasedAt !== 'string'
    || !('notes' in source) || !Array.isArray(source.notes)
    || source.notes.length === 0 || !source.notes.every((note): note is string => typeof note === 'string' && Boolean(note.trim()))) {
    throw new Error('App release metadata must include version, releasedAt, and non-empty release notes.');
  }
  if (!/^\d{4}\.\d{2}\.\d{2}(?:-r[1-9]\d*)?$/.test(source.version)) {
    throw new Error('App release version must use YYYY.MM.DD with an optional -rN revision.');
  }
  const week = source.version.slice(0, 10).replaceAll('.', '-');
  const start = new Date(`${week}T00:00:00Z`);
  const released = new Date(`${source.releasedAt}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== week || start.getUTCDay() !== 1) {
    throw new Error('App release version must identify a valid Monday in UTC.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(source.releasedAt) || !Number.isFinite(released.getTime())
    || released.toISOString().slice(0, 10) !== source.releasedAt || released.getTime() < start.getTime()
    || released.getTime() >= start.getTime() + 7 * 24 * 60 * 60 * 1000) {
    throw new Error('App release date must be a valid UTC date within the identified release week.');
  }
  return { version: source.version, releasedAt: source.releasedAt, notes: source.notes,
    buildId: randomUUID(), builtAt: new Date().toISOString() };
}

export function loadAppRelease() {
  return createAppRelease(JSON.parse(readFileSync(new URL('../../app-release.json', import.meta.url), 'utf8')));
}
