import type { ProductHarness } from '@libs/harness-ts/harness';
import type { OpenHarness } from '@libs/harness-ts/open-harness';

function unused(member: string): never {
  throw new Error(`the fake open harness does not provide ${member}`);
}

function isGiven<A extends unknown[]>(
  args: A | [],
  declared: A | undefined
): args is A {
  return args.length === (declared?.length ?? 0);
}

type FakeOpenParts = {
  readonly surface: ProductHarness;
  readonly dispose: () => Promise<void>;
};

// An open harness that carries only what the code under test calls: `apply`
// (against the given surface) and disposal. Every other member fails loudly if a test reaches for it.
export function fakeOpenHarness(parts: FakeOpenParts): OpenHarness {
  return {
    apply: async (action, ...args) => {
      if (!isGiven(args, action.args)) {
        throw new Error(
          `the fake open harness expects ${action.name}'s arguments`
        );
      }
      await Promise.resolve(action.act(parts.surface, ...args));
    },
    read: () => unused('read'),
    assert: () => unused('assert'),
    advanceTime: () => unused('advanceTime'),
    until: () => unused('until'),
    never: () => unused('never'),
    randomActions: () => unused('randomActions'),
    [Symbol.asyncDispose]: parts.dispose,
  };
}
