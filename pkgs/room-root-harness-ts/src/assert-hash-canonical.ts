import { isPlainRecord } from '@pkgs/message-shared-ts/message';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

function isKeyOrderCopy<S extends RoomState>(
  candidate: unknown,
  original: S
): candidate is S {
  if (!isPlainRecord(candidate)) return false;
  const originalEntries = Object.entries(original);
  return (
    originalEntries.length === Object.keys(candidate).length &&
    originalEntries.every(([key, value]) => Object.is(candidate[key], value))
  );
}

function reverseKeyCopy<S extends RoomState>(state: S): S {
  const rebuilt: unknown = Object.fromEntries(Object.entries(state).reverse());
  if (!isKeyOrderCopy(rebuilt, state)) {
    throw new Error('assertHashCanonical: key-reversed copy diverged');
  }
  return rebuilt;
}

export function assertHashCanonical<
  S extends RoomState,
  C extends RoomCommandPayload = RoomCommandPayload,
  E extends RoomEvent = RoomEvent,
>(module: RoomModule<S, C, E, string>, states: readonly S[]): void {
  for (const state of states) {
    const expected = module.commands.hash(state);
    const actual = module.commands.hash(reverseKeyCopy(state));
    if (actual !== expected) {
      throw new Error(
        `assertHashCanonical: hash depends on key order expected=${expected} actual=${actual}`
      );
    }
  }
}
