export const VERIFY_CI_COMMAND = 'turbo-ci-run.ts verify:ci';
export const PR_DEADLINE_SECONDS = 120;
export const RELEASE_CEILING_SECONDS = 600;
export const NIGHTLY_CEILING_SECONDS = 3600;
export const GOVERNANCE_FILE_CAP = 40;
export const ALLOWED_PULL_REQUEST_SECRET = 'TURBO_TOKEN';
export const MERGE_QUEUE_DEFERRAL = 'Verify Merge Queue';
export const NIGHTLY_DEFERRAL = 'nightly stage';

export const FACTORY_SCOPE_LITERALS: readonly string[] = [
  VERIFY_CI_COMMAND,
  'VERIFY_DEADLINE_SECONDS',
  'release-integrity',
  'allow-governance-change',
  'pulls.listFiles',
  'repos.getContent',
  NIGHTLY_DEFERRAL,
];
