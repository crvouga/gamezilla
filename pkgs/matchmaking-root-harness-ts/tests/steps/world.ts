import type { ScenarioContext } from '@pkgs/gherkin-shared-ts/registry';
import {
  defineParameterType,
  setWorld,
  stepsFor,
} from '@pkgs/gherkin-shared-ts/registry';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { registerTestCrashHandler } from '@pkgs/matchmaking-root-harness-ts/crash-handler';
import type { MatchmakingHarness } from '@pkgs/matchmaking-root-harness-ts/facade';
import { matchmaking } from '@pkgs/matchmaking-root-harness-ts/system';
import type { CurrentSearch } from '@pkgs/matchmaking-root-shared-ts/identity';

export type MatchmakingWorld = {
  readonly ctx: ScenarioContext;
  readonly harness: Run<MatchmakingHarness>;
  readonly disposeCrash: () => void;
  readonly firstWaits: Map<string, string>;
  readonly firstMatches: Map<string, string>;
  readonly awayViews: Map<string, CurrentSearch | null>;
  privateStatus: unknown;
  phase: 'Given' | 'When' | 'Then';
};

export const { Given, When, Then, Step } = stepsFor<MatchmakingWorld>();

defineParameterType({
  name: 'actor',
  regexp: /Alice|Bob|Carol|Dave|Eve/,
  transformer: (name) => name.toLowerCase(),
});

export function useMatchmakingWorld(): void {
  setWorld<MatchmakingWorld>({
    create: async (ctx) => {
      const disposeCrash = registerTestCrashHandler();
      const harness = await matchmaking.run({
        seed: ctx.testId,
        args: { replicas: 3 },
      });
      return {
        ctx,
        harness,
        disposeCrash,
        firstWaits: new Map(),
        firstMatches: new Map(),
        awayViews: new Map(),
        privateStatus: undefined,
        phase: 'Given',
      };
    },
    record: async (w, step, run) => {
      const keyword = step.keyword.trim();
      if (keyword === 'Given' || keyword === 'When' || keyword === 'Then')
        w.phase = keyword;
      return run();
    },
    dispose: async (w) => {
      await w.harness[Symbol.asyncDispose]();
      w.disposeCrash();
    },
  });
}
