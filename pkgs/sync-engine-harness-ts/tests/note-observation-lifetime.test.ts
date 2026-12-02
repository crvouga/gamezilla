import { expect, test } from 'bun:test';
import { matchStep } from '@pkgs/gherkin-shared-ts/registry';
import { exampleSystem } from '@pkgs/sync-engine-harness-ts/example-app-system';
import { noteBodies } from '@pkgs/sync-engine-harness-ts/reads';
import './steps/index';
import { OfflineDevices, type SyncWorld } from './steps/world';

async function existingStep(world: SyncWorld, text: string): Promise<void> {
  const matched = matchStep(text);
  if (matched.kind !== 'match') throw new Error(`Expected one step: ${text}`);
  await matched.definition.body(world, ...matched.args);
}

// The same world the Gherkin steps run against, opened directly so the test
// keeps its SyncWorld type.
async function openNoteWorld(): Promise<SyncWorld> {
  return {
    s: await exampleSystem.run({ seed: 1, args: { clientCount: 0 } }),
    devices: new Set(),
    spaceOf: new Map(),
    hostOf: new Map(),
    arrivalsMs: new Map(),
    offline: new OfflineDevices(),
    noteWatch: null,
  };
}

// regression: note-observation-starts-after-fast-delivery
test('seed 1 retains writing observations when both peers finish delivery before the Then begins', async () => {
  const world = await openNoteWorld();
  try {
    await existingStep(world, 'Alice and Bob are in the shared space "Trip"');
    await existingStep(
      world,
      'live updates to Alice and Bob are lost, repeated and delayed at random'
    );
    await existingStep(world, 'Alice and Bob keep writing notes');
    await world.s.until((s) => noteBodies(s, ['alice', 'bob']), {
      maxMs: 3000,
      pred: (rows) =>
        rows['alice/bob-note'] === 'bob 10' &&
        rows['bob/alice-note'] === 'alice 10',
    });
    expect(world.noteWatch?.changes()).toBeGreaterThan(0);
    await existingStep(
      world,
      'neither Alice nor Bob ever sees a note go back to what it said before'
    );
  } finally {
    await world.s[Symbol.asyncDispose]();
  }
});
