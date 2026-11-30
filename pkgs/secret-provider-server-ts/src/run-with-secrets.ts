import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { SecretsEnvs } from '@pkgs/secret-provider-shared-ts/local-secrets-cache';
import { runWithInfisicalSecrets } from './cli-run';

export type RunWithSecretsOptions = {
  readonly repoRoot: string;
  readonly configStore: ObjectStore;
  readonly childArgs: readonly string[];
  readonly envs: SecretsEnvs;
  readonly nowMs: number;
  readonly nowIso: string;
};

export async function runWithSecrets(
  options: RunWithSecretsOptions
): Promise<number> {
  return runWithInfisicalSecrets(options);
}
