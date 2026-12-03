import { afterEach, describe, expect, test } from 'bun:test';
import {
  useSpacePersonCues,
  watchPeople,
} from '@libs/spaces-client-ts/use-space-person-cues';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function mountSpace(self: string) {
  const [people, writePeople] = createSignal<readonly string[]>([]);
  const [live, writeLive] = createSignal(false);
  const cues: UiCue[] = [];
  function Probe() {
    useSpacePersonCues({ people, live, selfId: () => self });
    return null;
  }
  render(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      <Probe />
    </UiCueProvider>
  ));
  return {
    cues,
    inSpace: (ids: readonly string[]) => {
      writePeople(ids);
      flush();
    },
    live: (on: boolean) => {
      writeLive(on);
      flush();
    },
  };
}

describe("another person joining or leaving the space Alice's app has open", () => {
  test('is heard when they join after the roster was first read', () => {
    const space = mountSpace('alice');
    space.live(true);
    space.inSpace(['alice']);
    expect(space.cues).toEqual([]);
    space.inSpace(['alice', 'bob']);
    expect(space.cues).toEqual(['space-person-joined']);
  });

  test('is heard when they leave', () => {
    const space = mountSpace('alice');
    space.live(true);
    space.inSpace(['alice', 'bob']);
    space.inSpace(['alice']);
    expect(space.cues).toEqual(['space-person-left']);
  });

  test('is never heard for the roster as first read', () => {
    const space = mountSpace('alice');
    space.inSpace(['alice', 'bob', 'carol']);
    expect(space.cues).toEqual([]);
    space.live(true);
    expect(space.cues).toEqual([]);
    space.inSpace(['alice', 'bob', 'carol']);
    expect(space.cues).toEqual([]);
  });

  test("is never heard for Alice's own arrival after the host was first read", () => {
    const space = mountSpace('alice');
    space.live(true);
    space.inSpace(['bob']);
    space.inSpace(['bob', 'alice']);
    expect(space.cues).toEqual([]);
  });

  test('is never heard for a roster that is still empty when the room goes live', () => {
    const space = mountSpace('alice');
    space.live(true);
    space.inSpace([]);
    space.inSpace(['bob', 'alice']);
    expect(space.cues).toEqual([]);
  });

  test('is never heard while the room is not live, only what changed once it is', () => {
    const space = mountSpace('alice');
    space.live(true);
    space.inSpace(['alice', 'bob']);
    space.live(false);
    space.inSpace(['alice']);
    expect(space.cues).toEqual([]);
    space.live(true);
    expect(space.cues).toEqual(['space-person-left']);
  });

  test("is not heard again for one person's other device", () => {
    const space = mountSpace('alice');
    space.live(true);
    space.inSpace(['alice', 'bob']);
    space.inSpace(['alice', 'bob', 'alice']);
    expect(space.cues).toEqual([]);
  });
});

describe('what a roster change means for the ear', () => {
  test('tells joiners from leavers and ignores the viewer', () => {
    const reading = { live: true, selfId: 'alice' };
    expect(
      watchPeople(undefined, { ...reading, ids: ['alice', 'bob'] })
    ).toEqual({ known: new Set(['bob']), joined: false, left: false });
    expect(
      watchPeople(new Set(['bob']), { ...reading, ids: ['alice', 'carol'] })
    ).toEqual({ known: new Set(['carol']), joined: true, left: true });
    expect(
      watchPeople(new Set(['bob']), { ...reading, live: false, ids: [] })
    ).toEqual({ known: new Set(['bob']), joined: false, left: false });
  });
});
