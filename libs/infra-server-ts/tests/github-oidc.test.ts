import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';

const TOFU = join(import.meta.dirname, '../../infra-shared-ts/tofu');
const read = (path: string) => readFileSync(join(TOFU, path), 'utf8');

// regression: github-transfer-immutable-oidc-subject
test('CI trust matches the transferred repository immutable OIDC subject', () => {
  // The repository API resolves the former origin to the current owner
  // (owner ID 49178412); the repository ID remains 1165464734.
  const [owner, repo] = PRODUCT.external.sourceRepository.split('/');
  const prefix = `repo:${owner}@49178412/${repo}@1165464734`;
  const github = GLOBAL.github;
  expect(
    `repo:${github.owner}@${github.owner_id}/${github.repo}@${github.repo_id}`
  ).toBe(prefix);

  const bootstrap = read('stacks/bootstrap/main.tf');
  expect(bootstrap).toContain(
    'github_subject_prefix = "repo:${var.github.owner}@${var.github.owner_id}/${var.github.repo}@${var.github.repo_id}"'
  );
  expect(bootstrap).toMatch(
    /oidc_subject\s*= "\$\{local.github_subject_prefix\}:\*"/
  );
  expect(bootstrap).toMatch(
    /oidc_audience\s*= "https:\/\/github.com\/\$\{var.github.owner\}"/
  );
  const variables = read('stacks/bootstrap/variables.tf');
  expect(variables).toMatch(/owner_id\s*= string/);
  expect(variables).toMatch(/repo_id\s*= string/);

  const infisical = read('modules/ci-identity/main.tf');
  expect(infisical).toContain('from = infisical_identity_oidc_auth.github');
  expect(infisical).toContain('to   = infisical_identity_oidc_auth.ci');
  expect(infisical).toMatch(/bound_subject\s*= var.oidc_subject/);
  expect(infisical).toMatch(/bound_audiences\s*= \[var.oidc_audience\]/);
  expect(infisical).not.toContain('repo:${var.github_repository}');
});
