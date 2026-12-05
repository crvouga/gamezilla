import { expect, test } from 'bun:test';
import {
  type SpaceStageLoadingFacts,
  spaceStageLoading,
} from '@libs/spaces-client-ts/space-stage-loading';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const settled: SpaceStageLoadingFacts = {
  live: true,
  online: true,
  roomHydrated: true,
  hasSyncedState: true,
  browseReady: true,
};

// regression: space-stage-shows-game-picker-before-chosen-game
test('opening a restored online room waits for a complete room state', () => {
  expect(spaceStageLoading({ ...settled, hasSyncedState: false })).toBe(true);
  expect(spaceStageLoading(settled)).toBe(false);
});

test('offline play starts after the room and the device’s game choice are read', () => {
  const offline = { ...settled, online: false, hasSyncedState: false };
  expect(spaceStageLoading({ ...offline, roomHydrated: false })).toBe(true);
  expect(spaceStageLoading({ ...offline, browseReady: false })).toBe(true);
  expect(spaceStageLoading(offline)).toBe(false);
});

test('membership and both sources of the game choice must resolve before the stage opens', () => {
  assertProperty(
    'an incomplete entry never opens a game screen',
    fc.property(
      fc.record({
        live: fc.boolean(),
        online: fc.boolean(),
        roomHydrated: fc.boolean(),
        hasSyncedState: fc.boolean(),
        browseReady: fc.boolean(),
      }),
      (facts) => {
        if (!spaceStageLoading(facts)) {
          expect(facts.live && facts.roomHydrated && facts.browseReady).toBe(
            true
          );
          if (facts.online) expect(facts.hasSyncedState).toBe(true);
        }
      }
    )
  );
});
