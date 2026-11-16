export interface AppRelease {
  version: string;
  releasedAt: string;
  notes: string[];
  buildId: string;
  builtAt: string;
}

export const appRelease: AppRelease = __APP_RELEASE__;

export function supportDetails() {
  return [
    'MD SyncLens',
    `App release: ${appRelease.version}`,
    `Build ID: ${appRelease.buildId}`,
    `Release date (UTC): ${appRelease.releasedAt}`,
    `Built at (UTC): ${appRelease.builtAt}`,
  ].join('\n');
}
