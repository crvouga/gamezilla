import { expect, test } from 'bun:test';
import {
  type Action,
  apply,
} from '@pkgs/room-formal-harness-ts/adversarial-actions';
import { checkWorld } from '@pkgs/room-formal-harness-ts/adversarial-invariants';
import { AdversarialWorld } from '@pkgs/room-formal-harness-ts/adversarial-world';

test('ProjectionConfidential does not false-positive when one sealed note text is a numeric prefix of another', async () => {
  const actions: readonly Action[] = [
    { k: 'connect', person: 'eve' },
    { k: 'fault', fault: 'before' },
    { k: 'send', person: 'eve', kind: 'add', tag: 0 },
    { k: 'connect', person: 'host' },
    { k: 'connect', person: 'host' },
    { k: 'forge', person: 'host', as: 'host' },
    { k: 'replay', person: 'host', pick: 0, kind: 'add' },
    { k: 'tick', ms: 0 },
    { k: 'replay', person: 'host', pick: 27, kind: 'note' },
    { k: 'send', person: 'host', kind: 'note', tag: 2 },
    { k: 'send', person: 'host', kind: 'add', tag: 0 },
  ];
  const world = await AdversarialWorld.open();
  try {
    for (const action of actions) {
      const refusal = await apply(world, action);
      expect(refusal).toBeNull();
      expect(await checkWorld(world)).toBeNull();
    }
  } finally {
    world.server.dispose();
  }
});
