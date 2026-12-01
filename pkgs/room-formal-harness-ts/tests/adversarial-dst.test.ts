import { expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  actionArbitrary,
  apply,
} from '@pkgs/room-formal-harness-ts/adversarial-actions';
import { checkWorld } from '@pkgs/room-formal-harness-ts/adversarial-invariants';
import { AdversarialWorld } from '@pkgs/room-formal-harness-ts/adversarial-world';
import fc from 'fast-check';

test('production room code holds every invariant under adversarial schedules', async () => {
  await assertProperty(
    'adversarial room schedules',
    fc.asyncProperty(
      fc.array(actionArbitrary, { minLength: 8, maxLength: 60 }),
      async (actions) => {
        const world = await AdversarialWorld.open();
        for (const [step, action] of actions.entries()) {
          const refusal = await apply(world, action);
          const violation =
            refusal === null
              ? await checkWorld(world)
              : { invariant: 'AuthorityByConstruction', detail: refusal };
          if (violation !== null)
            throw new Error(
              `step ${String(step)} ${JSON.stringify(action)} violated ${violation.invariant}: ${violation.detail}`
            );
        }
        world.server.dispose();
      }
    ),
    { numRuns: 400 }
  );
  expect(true).toBe(true);
}, 120_000);
