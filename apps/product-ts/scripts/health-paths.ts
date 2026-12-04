import { join, resolve } from 'node:path';

export const PACKAGE_DIR = resolve(import.meta.dir, '..');
export const REPO_ROOT = resolve(PACKAGE_DIR, '../..');
export const STEPS_ENTRY = join(PACKAGE_DIR, 'tests/steps/live-index.ts');
export const SLO_ENTRY = join(PACKAGE_DIR, 'tests/openslo/index.ts');
export const FEATURE_SUFFIX = '.feature';
export const SLO_SUFFIX = '.openslo.yaml';

export type RunDirs = { readonly stubDir: string; readonly reportDir: string };

export const FEATURE_DIRS: RunDirs = {
  stubDir: join(PACKAGE_DIR, '.cache/spec-live'),
  reportDir: join(PACKAGE_DIR, '.cache/health-report'),
};
export const OBJECTIVE_DIRS: RunDirs = {
  stubDir: join(PACKAGE_DIR, '.cache/spec-live-objectives'),
  reportDir: join(PACKAGE_DIR, '.cache/health-objectives-report'),
};

export const ALERT_FAILURES_DIR = join(REPO_ROOT, '.cache/health-alerts');

export function alertFailuresFile(environment: string): string {
  return join(ALERT_FAILURES_DIR, `failures-${environment}.json`);
}
