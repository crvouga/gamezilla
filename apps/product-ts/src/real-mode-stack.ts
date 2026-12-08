// @io-wall-ok environment
import type { LocalStackHandle } from '@apps/product-api-ts/scripts/boot-local-stack';
import { bootLocalStack } from '@apps/product-api-ts/scripts/boot-local-stack';
import { LOCAL_DATABASE_URL } from '@pkgs/postgres-local-shared-ts/ports';

export type MaxFidelityStack = {
  ensure(): Promise<void>;
  stop(): Promise<void>;
};

function applyEnv(s3: Readonly<Record<string, string>>): void {
  process.env['DATABASE_URL'] = LOCAL_DATABASE_URL;
  process.env['HARNESS_API_DATABASE_URL'] = LOCAL_DATABASE_URL;
  for (const [name, value] of Object.entries(s3)) process.env[name] = value;
}

export function createMaxFidelityStack(): MaxFidelityStack {
  let started: Promise<void> | undefined;
  let active: LocalStackHandle | undefined;
  return {
    ensure() {
      started ??= (async () => {
        const stack = await bootLocalStack({ skipPostgres: true });
        active = stack;
        applyEnv(stack.s3);
      })();
      return started;
    },
    async stop() {
      await started;
      await active?.stop();
      active = undefined;
      started = undefined;
    },
  };
}
