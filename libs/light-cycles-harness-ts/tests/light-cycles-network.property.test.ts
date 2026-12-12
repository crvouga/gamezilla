import { expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import {
  lightCyclesRecording,
  lightCyclesStep,
  observeLightCyclesRecording,
  verifyLightCyclesRecording,
} from './light-cycles-network-checks';

const seed = fc.integer({ min: 1, max: 1_000_000 });
const steps = fc.array(lightCyclesStep, { minLength: 4, maxLength: 32 });

test('a Quad arena over real rooms keeps its rules through seeded faults, and every device converges', async () => {
  await assertProperty(
    'Light Cycles Quad adverse network',
    fc.asyncProperty(seed, steps, (runSeed, scenario) =>
      verifyLightCyclesRecording(lightCyclesRecording(runSeed, scenario))
    )
  );
}, 120_000);

test('a recorded scenario replays to the same publications, inputs and refusals', async () => {
  await assertProperty(
    'Light Cycles Quad replay determinism',
    fc.asyncProperty(seed, steps, async (runSeed, scenario) => {
      const recording = lightCyclesRecording(runSeed, scenario);
      const first = await observeLightCyclesRecording(recording);
      const second = await observeLightCyclesRecording(recording);
      expect(second.timeline).toEqual(first.timeline);
      expect(second.outcome).toEqual(first.outcome);
    }),
    { numRuns: 8 }
  );
}, 240_000);

test('a disconnected rider never rewinds from round over to running on reconnect', async () => {
  await verifyLightCyclesRecording(
    lightCyclesRecording(1, [
      { action: 'dropConnection', args: ['erin'] },
      { action: 'joinLateSpectator', args: [] },
      { action: 'steerRider', args: ['red', 'valid'] },
      { action: 'steerRider', args: ['red', 'valid'] },
      { action: 'steerRider', args: ['blue', 'valid'] },
      { action: 'steerRider', args: ['red', 'valid'] },
      { action: 'steerRider', args: ['red', 'valid'] },
      { action: 'steerRider', args: ['red', 'valid'] },
      { action: 'steerRider', args: ['black', 'valid'] },
      { action: 'holdSnapshots', args: ['alice', 300] },
      { action: 'advanceArena', args: [384] },
      { action: 'impairLink', args: ['alice', 0, 0] },
      { action: 'dropConnection', args: ['dave'] },
      { action: 'steerRider', args: ['black', 'reversed'] },
      { action: 'steerRider', args: ['white', 'valid'] },
    ])
  );
});

test('a replacement connection preserves the round clock across held snapshots', async () => {
  await verifyLightCyclesRecording(
    lightCyclesRecording(1, [
      { action: 'stallAuthority', args: [150] },
      { action: 'holdSnapshots', args: ['alice', 1200] },
      { action: 'steerRider', args: ['white', 'valid'] },
      { action: 'forgeCommand', args: ['spectator'] },
      { action: 'stallAuthority', args: [1000] },
      { action: 'steerRider', args: ['white', 'valid'] },
      { action: 'steerRider', args: ['white', 'valid'] },
      { action: 'replaceConnection', args: ['alice'] },
      { action: 'advanceArena', args: [100] },
      { action: 'stallAuthority', args: [150] },
      { action: 'holdSnapshots', args: ['alice', 300] },
      { action: 'steerRider', args: ['white', 'valid'] },
    ])
  );
});
