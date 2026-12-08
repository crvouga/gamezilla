// @io-wall-ok build dynamic
import type {
  MutateResult,
  Mutation,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';

export const TEST_MUTATIONS_GLOBAL = '__testMutations';

export type TestMutationVerdict =
  | { readonly result: MutateResult }
  | { readonly error: string };

export type TestMutations = {
  send(name: string, args: string): string;
  verdict(ticket: string): string | null;
};

type Mutate = <A>(mutation: Mutation<A>, args: A) => Promise<MutateResult>;

const env = import.meta.env;

type RegistrySource = MutationRegistry | (() => Promise<MutationRegistry>);

export function exposeMutationsForTests(
  mutate: Mutate,
  registry: RegistrySource
): void {
  if (env['VITE_TEST_HOOKS'] !== '1') return;
  Reflect.set(
    globalThis,
    TEST_MUTATIONS_GLOBAL,
    createTestMutations(mutate, registry)
  );
}

export function createTestMutations(
  mutate: Mutate,
  registry: RegistrySource
): TestMutations {
  const verdicts = new Map<string, TestMutationVerdict | null>();
  let sent = 0;
  return {
    send: (name, args) => {
      sent += 1;
      const ticket = String(sent);
      verdicts.set(ticket, null);
      const run = async (): Promise<void> => {
        const resolved =
          typeof registry === 'function' ? await registry() : registry;
        const mutation = Object.values(resolved).find((m) => m.name === name);
        if (mutation === undefined) {
          verdicts.set(ticket, { error: `Unknown mutation ${name}` });
          return;
        }
        const result = await mutate(mutation, JSON.parse(args) as unknown);
        verdicts.set(ticket, { result });
      };
      void run().catch((error: unknown) =>
        verdicts.set(ticket, {
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return ticket;
    },
    verdict: (ticket) => {
      const verdict = verdicts.get(ticket);
      if (verdict === undefined) return JSON.stringify({ error: 'No ticket' });
      return verdict === null ? null : JSON.stringify(verdict);
    },
  };
}
