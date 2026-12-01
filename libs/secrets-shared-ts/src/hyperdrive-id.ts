// @io-wall-ok clock timers random network environment
import { HEX32_RE } from './cloudflare';
import type { SecretInput } from './secret';
import { Secret } from './secret';

async function validateHyperdriveId(input: SecretInput): Promise<void> {
  if (!HEX32_RE.test(input.secretValue.trim())) {
    throw new Error('Must be a 32-character hex Hyperdrive config id');
  }
}

export const HYPERDRIVE_ID = new Secret({
  name: 'HYPERDRIVE_ID',
  hint: "Hyperdrive config in front of the env's Postgres — derived by OpenTofu (libs/infra-shared-ts/tofu/modules/database).",
  managedBy: 'tofu',
  validate: validateHyperdriveId,
});
