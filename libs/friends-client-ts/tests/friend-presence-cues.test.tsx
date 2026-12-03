import { afterEach, describe, expect, test } from 'bun:test';
import { useFriendPresenceCues } from '@libs/friends-client-ts/use-friend-presence-cues';
import {
  type FriendPresence,
  friendPresence,
  presenceChange,
  watchFriendPresence,
} from '@libs/friends-client-ts/watch-friend-presence';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

const FRIENDS = ['bob', 'carol', 'dave'];

function readingOf(...live: readonly string[]): FriendPresence {
  return friendPresence(FRIENDS, new Set(live));
}

function mountFriendsList() {
  const [connected, writeConnected] = createSignal(true);
  const [presence, writePresence] = createSignal<FriendPresence | undefined>(
    undefined
  );
  const cues: UiCue[] = [];
  function Probe() {
    useFriendPresenceCues({ connected, presence });
    return null;
  }
  render(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <Probe />
    </UiCueProvider>
  ));
  return {
    cues,
    read: (reading: FriendPresence | undefined) => {
      writePresence(reading);
      flush();
    },
    connected: (on: boolean) => {
      writeConnected(on);
      flush();
    },
  };
}

describe("a friend going live or leaving while Alice's friends list is open", () => {
  test('is heard as online when a friend newly appears in a live room', () => {
    const list = mountFriendsList();
    list.read(readingOf());
    list.read(readingOf('bob'));
    expect(list.cues).toEqual(['friend-online']);
  });

  test('is heard as offline when a friend leaves every live room', () => {
    const list = mountFriendsList();
    list.read(readingOf('bob'));
    list.read(readingOf());
    expect(list.cues).toEqual(['friend-offline']);
  });

  test('is one sound for friends arriving together', () => {
    const list = mountFriendsList();
    list.read(readingOf());
    list.read(readingOf('bob', 'carol', 'dave'));
    expect(list.cues).toEqual(['friend-online']);
  });

  test('is one sound for friends leaving together', () => {
    const list = mountFriendsList();
    list.read(readingOf('bob', 'carol', 'dave'));
    list.read(readingOf());
    expect(list.cues).toEqual(['friend-offline']);
  });

  test('is silent for a friend moving between rooms', () => {
    const list = mountFriendsList();
    list.read(readingOf('bob'));
    list.read(readingOf('bob'));
    expect(list.cues).toEqual([]);
  });

  test('is silent for the list as first read, however many are live', () => {
    const list = mountFriendsList();
    list.read(undefined);
    expect(list.cues).toEqual([]);
    list.read(readingOf('bob', 'carol'));
    expect(list.cues).toEqual([]);
  });

  test('is silent for the catch-up after the connection comes back', () => {
    const list = mountFriendsList();
    list.read(readingOf('bob'));
    list.connected(false);
    list.read(readingOf('carol'));
    list.connected(true);
    expect(list.cues).toEqual([]);
    list.read(readingOf('carol', 'dave'));
    expect(list.cues).toEqual(['friend-online']);
  });
});

describe('what two readings of the friends list mean for the ear', () => {
  test('only friends known to both readings can come or go', () => {
    const before = friendPresence(['bob'], new Set(['bob']));
    const after = friendPresence(['carol'], new Set(['carol']));
    expect(presenceChange(before, after)).toBeNull();
  });

  test('a friend arriving wins over one leaving in the same batch', () => {
    expect(presenceChange(readingOf('bob'), readingOf('carol'))).toBe('online');
  });

  test('is waiting until the first reading, and starts over when disconnected', () => {
    const live = { connected: true, presence: readingOf('bob') };
    expect(watchFriendPresence(undefined, live)).toEqual({
      known: live.presence,
      change: null,
    });
    expect(
      watchFriendPresence(live.presence, { ...live, presence: undefined })
    ).toEqual({ known: live.presence, change: null });
    expect(
      watchFriendPresence(live.presence, { ...live, connected: false })
    ).toEqual({ known: undefined, change: null });
  });
});
