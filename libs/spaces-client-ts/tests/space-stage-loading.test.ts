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
  roomCurrent: true,
  hasSyncedState: true,
  startedHere: false,
  browseReady: true,
};

// regression: space-stage-shows-game-picker-before-chosen-game
test('opening a restored online room waits for a complete room state', () => {
  expect(spaceStageLoading({ ...settled, hasSyncedState: false })).toBe(true);
  expect(spaceStageLoading(settled)).toBe(false);
});

test('a saved room whose connection dropped waits for the room to answer again', () => {
  expect(spaceStageLoading({ ...settled, roomCurrent: false })).toBe(true);
});

test('a space started on this device opens straight onto its game picker', () => {
  expect(
    spaceStageLoading({
      ...settled,
      hasSyncedState: false,
      roomCurrent: false,
      startedHere: true,
    })
  ).toBe(false);
  expect(
    spaceStageLoading({
      ...settled,
      live: false,
      roomHydrated: false,
      browseReady: false,
      startedHere: true,
    })
  ).toBe(false);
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
        roomCurrent: fc.boolean(),
        hasSyncedState: fc.boolean(),
        startedHere: fc.boolean(),
        browseReady: fc.boolean(),
      }),
      (facts) => {
        if (!(spaceStageLoading(facts) || facts.startedHere)) {
          expect(facts.live && facts.roomHydrated && facts.browseReady).toBe(
            true
          );
          if (facts.online && !facts.startedHere) {
            expect(facts.hasSyncedState && facts.roomCurrent).toBe(true);
          }
        }
      }
    )
  );
});
