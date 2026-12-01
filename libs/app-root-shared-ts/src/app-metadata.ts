// @io-wall-ok build
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import {
  assertCommitDateIso,
  COMMIT_HASH_HEX_REGEX,
} from '@pkgs/git-shared-ts/git';

export const SECURITY_CONTACT = PRODUCT.brand.securityContact.replace(
  /^mailto:/,
  ''
);

export const APP_VERSION = '1.0.0';

type CommitEnv = {
  readonly VITE_COMMIT_HASH?: string;
  readonly VITE_COMMIT_DATE?: string;
};

function commitEnv(): CommitEnv {
  const env: CommitEnv = import.meta.env;
  return env;
}

export function hasCommitProvenance(): boolean {
  const env = commitEnv();
  return (
    typeof env.VITE_COMMIT_HASH === 'string' &&
    typeof env.VITE_COMMIT_DATE === 'string'
  );
}

export function getCommitHash(): string {
  const raw = commitEnv().VITE_COMMIT_HASH;
  assert.string(
    raw,
    'VITE_COMMIT_HASH is required; run `bun run dev` (with secret store) or set apps/product-client-ts/.env.local'
  );
  const normalized = raw.trim().toLowerCase();
  assert.nonEmptyString(
    normalized,
    'VITE_COMMIT_HASH is required; run `bun run dev` (with secret store) or set apps/product-client-ts/.env.local'
  );
  assert.ok(
    COMMIT_HASH_HEX_REGEX.test(normalized),
    'VITE_COMMIT_HASH must be a lowercase hex commit SHA',
    { raw }
  );
  return normalized;
}

export function getShortCommitHash(): string {
  return getCommitHash().slice(0, 7);
}

export function getCommitDate(): string {
  const raw = commitEnv().VITE_COMMIT_DATE;
  assert.string(
    raw,
    'VITE_COMMIT_DATE is required; run `bun run dev` (with secret store) or set apps/product-client-ts/.env.local'
  );
  const normalized = raw.trim();
  assertCommitDateIso(normalized);
  return normalized;
}
