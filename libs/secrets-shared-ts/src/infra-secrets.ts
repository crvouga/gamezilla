// @io-wall-ok clock timers random network environment
import { GITHUB_REPOSITORY } from '@libs/infra-shared-ts/global';
import { probeIssueWrite } from './feedback-secrets';
import type { SecretInput } from './secret';
import { requireNonEmpty, Secret } from './secret';

async function validateMinLength(
  input: SecretInput,
  name: string,
  min: number
): Promise<void> {
  requireNonEmpty(input.secretValue, name);
  if (input.secretValue.trim().length < min) {
    throw new Error(`${name} must be at least ${String(min)} characters`);
  }
}

export const TOFU_STATE_PASSPHRASE = new Secret({
  name: 'TOFU_STATE_PASSPHRASE',
  hint: [
    'Passphrase OpenTofu derives the state/plan encryption key from (pbkdf2 → AES-GCM).',
    'Generate once: openssl rand -base64 48. Losing it makes the state unreadable;',
    'rotating it needs an OpenTofu `fallback` key block. Never pushed to a Worker.',
  ].join('\n'),
  validate: (input) => validateMinLength(input, 'TOFU_STATE_PASSPHRASE', 32),
});

export const TOFU_STATE_ACCESS_KEY_ID = new Secret({
  name: 'TOFU_STATE_ACCESS_KEY_ID',
  hint: [
    'R2 S3 access key id for the OpenTofu state bucket (global.tfvars.json `state.bucket`).',
    'Written by `bun run infra:bootstrap` (libs/infra-shared-ts/tofu/modules/state).',
  ].join('\n'),
  managedBy: 'tofu',
  validate: (input) => validateMinLength(input, 'TOFU_STATE_ACCESS_KEY_ID', 16),
});

export const TOFU_STATE_SECRET_ACCESS_KEY = new Secret({
  name: 'TOFU_STATE_SECRET_ACCESS_KEY',
  hint: 'R2 S3 secret access key paired with TOFU_STATE_ACCESS_KEY_ID (written by `bun run infra:bootstrap`).',
  managedBy: 'tofu',
  validate: (input) =>
    validateMinLength(input, 'TOFU_STATE_SECRET_ACCESS_KEY', 32),
});

export const PLANETSCALE_SERVICE_TOKEN_ID = new Secret({
  name: 'PLANETSCALE_SERVICE_TOKEN_ID',
  hint: "PlanetScale service token id. OpenTofu creates each environment's Postgres database with it. Account-wide, shared.",
  validate: (input) =>
    validateMinLength(input, 'PLANETSCALE_SERVICE_TOKEN_ID', 8),
});

export const PLANETSCALE_SERVICE_TOKEN = new Secret({
  name: 'PLANETSCALE_SERVICE_TOKEN',
  hint: 'PlanetScale service token paired with PLANETSCALE_SERVICE_TOKEN_ID. Account-wide, shared. Never pushed to a Worker.',
  validate: (input) =>
    validateMinLength(input, 'PLANETSCALE_SERVICE_TOKEN', 16),
});

export const GITHUB_ADMIN_TOKEN = new Secret({
  name: 'GITHUB_ADMIN_TOKEN',
  hint: [
    'GitHub token with repository admin rights: the bootstrap stack manages the',
    'repository, branch protection and Actions variables (libs/infra-shared-ts/tofu/modules/repository),',
    `and the API Worker opens bug report issues in ${GITHUB_REPOSITORY} with it.`,
  ].join('\n'),
  pushToApiWorker: true,
  validate: async (input) => {
    await validateMinLength(input, 'GITHUB_ADMIN_TOKEN', 20);
    await probeIssueWrite(input.secretValue.trim(), GITHUB_REPOSITORY);
  },
});

export const GITHUB_DISPATCH_TOKEN = new Secret({
  name: 'GITHUB_DISPATCH_TOKEN',
  hint: [
    'Optional. Fine-grained personal access token for the single repository',
    `${GITHUB_REPOSITORY} with Repository permissions: Contents: Read and write (nothing else).`,
    `Create at: https://github.com/settings/personal-access-tokens/new?name=grafana-slo-alert-dispatch&description=Grafana+SLO+alert+repository_dispatch+for+${encodeURIComponent(GITHUB_REPOSITORY)}&target_name=${encodeURIComponent(GITHUB_REPOSITORY.split('/')[0] ?? '')}&expires_in=90&contents=write`,
    'Grafana alerting sends it to the GitHub repository_dispatch API (event grafana-alert) when a',
    'page or push alert fires or resolves, so the SLO failure issue opens and closes within seconds',
    '(libs/infra-shared-ts/tofu/modules/alert-routing; applied by `apply:alerting`).',
    'Without it that path is inert and the daily Health run still files the issues.',
    'Recommended: run `bun run factory:slo-setup` (interactive wizard with live verification), or',
    '`bun run secrets:seed GITHUB_DISPATCH_TOKEN` to store GH_DISPATCH_TOKEN in the production',
    'GitHub environment. Never pushed to a Worker.',
  ].join('\n'),
  optional: true,
  validate: (input) => validateMinLength(input, 'GITHUB_DISPATCH_TOKEN', 20),
});
