import { describe, expect, it } from 'bun:test';
import type { SpaceOpenRoomEntry } from '@libs/spaces-client-ts/space-open-rooms-store';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRoomEntry,
  useSpaceOpenRooms,
  useSpaceOpenRoomsRegistry,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import type { RoomCommandPayload } from '@pkgs/room-root-shared-ts/types';
import { render, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createEffect } from 'solid-js';
import { openSpaceRoom } from './open-space-room';

async function stubEntry(
  clientId: string,
  dispatch: (payload: RoomCommandPayload) => void = () => undefined,
  isCurrent: () => boolean = () => true
): Promise<SpaceOpenRoomEntry> {
  return {
    clientId,
    admitted: true,
    isCurrent,
    room: await openSpaceRoom(clientId, {
      command: (payload) => {
        dispatch(payload);
        return {
          id: 'stub',
          error: null,
          wait: async () => ({ kind: 'committed', entries: [], throughSeq: 0 }),
        };
      },
    }),
  };
}

function EntryProbe(props: {
  readonly spaceId: string;
  readonly onEntry: (entry: SpaceOpenRoomEntry | null) => void;
}): JSX.Element {
  const entry = useSpaceOpenRoomEntry(() => props.spaceId);
  createEffect(
    () => ({ entry: entry(), onEntry: props.onEntry }),
    (now) => now.onEntry(now.entry)
  );
  return null;
}

function CommitButton(props: {
  readonly spaceId: string;
  readonly entry: SpaceOpenRoomEntry;
  readonly testId?: string;
}): JSX.Element {
  const setEntry = useSpaceOpenRoomsRegistry();
  return (
    <button
      data-testid={props.testId ?? 'commit'}
      type="button"
      onClick={() => setEntry(props.spaceId, props.entry)}
    >
      commit
    </button>
  );
}

function DispatchProbe(props: { readonly spaceId: string }): JSX.Element {
  const { dispatch } = useSpaceOpenRooms();
  return (
    <button
      data-testid="dispatch"
      type="button"
      onClick={() => {
        const payload: RoomCommandPayload = {
          type: asKeyword('team-cmd/select-game'),
          payload: { game: 'race' },
        };
        dispatch(props.spaceId, payload);
      }}
    >
      dispatch
    </button>
  );
}

function mount(node: () => JSX.Element): () => void {
  const view = render(node);
  return () => view.unmount();
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

async function reRendersEntryAfterRegistryCommit(): Promise<void> {
  const seen: Array<SpaceOpenRoomEntry | null> = [];
  const entry = await stubEntry('client-1');

  const unmount = mount(() => (
    <SpaceOpenRoomsStoreProvider>
      <EntryProbe
        spaceId="space-1"
        onEntry={(e) => {
          seen.push(e);
        }}
      />
      <CommitButton spaceId="space-1" entry={entry} />
    </SpaceOpenRoomsStoreProvider>
  ));
  await flush();

  expect(seen.at(-1)).toBeNull();

  screen.getByTestId('commit').click();
  await flush();

  expect(seen.at(-1)).toBe(entry);
  expect(seen.at(-1)?.clientId).toBe('client-1');

  unmount();
}

async function buffersDispatchUntilCommit(): Promise<void> {
  const dispatched: RoomCommandPayload[] = [];
  let roomDispatchCount = 0;
  const entry = await stubEntry('client-2', (p) => {
    roomDispatchCount += 1;
    dispatched.push(p);
  });

  const unmount = mount(() => (
    <SpaceOpenRoomsStoreProvider>
      <DispatchProbe spaceId="space-2" />
      <CommitButton spaceId="space-2" entry={entry} />
    </SpaceOpenRoomsStoreProvider>
  ));

  screen.getByTestId('dispatch').click();
  expect(roomDispatchCount).toBe(0);

  screen.getByTestId('commit').click();
  expect(roomDispatchCount).toBe(1);
  expect(dispatched[0]?.payload).toEqual({ game: 'race' });

  unmount();
}

async function holdsCommandForReplacementRoom(): Promise<void> {
  const toClosing: RoomCommandPayload[] = [];
  const toReplacement: RoomCommandPayload[] = [];
  let closing = false;
  const first = await stubEntry(
    'client-3',
    (p) => toClosing.push(p),
    () => !closing
  );
  const replacement = await stubEntry('client-3', (p) => toReplacement.push(p));

  const unmount = mount(() => (
    <SpaceOpenRoomsStoreProvider>
      <DispatchProbe spaceId="space-3" />
      <CommitButton spaceId="space-3" entry={first} />
      <CommitButton spaceId="space-3" entry={replacement} testId="replace" />
    </SpaceOpenRoomsStoreProvider>
  ));

  screen.getByTestId('commit').click();
  closing = true;
  screen.getByTestId('dispatch').click();
  expect(toClosing).toEqual([]);
  expect(toReplacement).toEqual([]);

  screen.getByTestId('replace').click();
  expect(toClosing).toEqual([]);
  expect(toReplacement.map((p) => p.payload)).toEqual([{ game: 'race' }]);

  unmount();
}

describe('SpaceOpenRoomsStoreProvider entries notify', () => {
  it(
    're-renders useSpaceOpenRoomEntry after registry commit',
    reRendersEntryAfterRegistryCommit
  );
  it(
    'buffers dispatch until commit then flushes to the room',
    buffersDispatchUntilCommit
  );
  // regression: space-command-lost-to-replaced-room
  it(
    'holds a command issued while the room is being replaced for the replacement',
    holdsCommandForReplacementRoom
  );
});
