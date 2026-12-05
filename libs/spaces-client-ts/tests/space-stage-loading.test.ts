import { expect, test } from 'bun:test';
import {
  type SpaceStageLoadingFacts,
  spaceStageLoading,
} from '@libs/spaces-client-ts/space-stage-loading';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const settled: SpaceStageLoadingFacts = {
  hasLocalRoomState: false,
  live: true,
  online: true,
  hostConnection: 'ready',
  menuKept: true,
  roomSynced: true,
  roomEverSynced: true,
};

const facts = fc.record({
  hasLocalRoomState: fc.boolean(),
  live: fc.boolean(),
  online: fc.boolean(),
  hostConnection: fc.constantFrom(
    'ready',
    'loading',
    'offline',
    'host-offline'
  ),
  menuKept: fc.boolean(),
  roomSynced: fc.boolean(),
  roomEverSynced: fc.boolean(),
});

// regression: space-stage-shows-game-picker-before-chosen-game
test('a host reloading a space waits for the room instead of showing the game picker', () => {
  expect(
    spaceStageLoading({
      ...settled,
      menuKept: true,
      roomSynced: false,
      roomEverSynced: false,
    })
  ).toBe(true);
  expect(spaceStageLoading(settled)).toBe(false);
});

test('a host can use a locally created or restored room before the server answers', () => {
  expect(
    spaceStageLoading({
      ...settled,
      hasLocalRoomState: true,
      menuKept: false,
      roomSynced: false,
      roomEverSynced: false,
    })
  ).toBe(false);
});

test('once the room has answered, a brief reconnect keeps the stage', () => {
  expect(
    spaceStageLoading({ ...settled, roomSynced: false, roomEverSynced: true })
  ).toBe(false);
});

test('an offline device or an absent host shows what it has', () => {
  const unsynced = { ...settled, roomSynced: false, roomEverSynced: false };
  expect(spaceStageLoading({ ...unsynced, online: false })).toBe(false);
  expect(
    spaceStageLoading({ ...unsynced, hostConnection: 'host-offline' })
  ).toBe(false);
});

test('the stage never shows a chosen-game-less picker while the room is unanswered and online', () => {
  assertProperty(
    'waits while the room is unanswered',
    fc.property(facts, (each) => {
      const answered = each.roomSynced || each.roomEverSynced;
      const waiting = each.live && each.online && !answered;
      if (
        waiting &&
        each.hostConnection !== 'host-offline' &&
        !(each.hasLocalRoomState && each.hostConnection === 'ready')
      )
        expect(spaceStageLoading(each)).toBe(true);
      if (!each.live) expect(spaceStageLoading(each)).toBe(true);
    })
  );
});
