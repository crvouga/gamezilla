import type { ScenarioContext } from '@pkgs/gherkin-shared-ts/registry';
import {
  defineParameterType,
  setWorld,
  stepsFor,
} from '@pkgs/gherkin-shared-ts/registry';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import type { RoomHarness } from '@pkgs/room-root-harness-ts/harness';

export type RoomWorld = {
  readonly ctx: ScenarioContext;
  harness: Run<RoomHarness> | null;
};

export const { Given, When, Then } = stepsFor<RoomWorld>();

export function room(w: RoomWorld): Run<RoomHarness> {
  if (w.harness === null) {
    throw new Error(
      'no room is open — the scenario needs a Given that opens one'
    );
  }
  return w.harness;
}

defineParameterType({
  name: 'actor',
  regexp: /Alice|Bob|Carol|Dave|Eve|White|Black/,
  transformer: (name) => name.toLowerCase(),
});

export function useRoomWorld(): void {
  setWorld<RoomWorld>({
    create: async (ctx) => ({ ctx, harness: null }),
    dispose: async (w) => {
      await w.harness?.[Symbol.asyncDispose]();
    },
  });
}
