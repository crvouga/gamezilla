/**
 * Every device a multiplayer journey searches on retires its search when the
 * scenario closes. The live pool is shared: a search left waiting is the next
 * person's opponent, and that game is aborted when nobody plays its first move.
 */
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import type {
  JourneyGestures,
  JourneyHost,
} from '@libs/runtime-harness-ts/journey-types';
import { endMultiplayerSpace } from '@libs/runtime-harness-ts/multiplayer-search-recovery';
import { parseFeature } from '@pkgs/gherkin-shared-ts/parse';
import { matchStep } from '@pkgs/gherkin-shared-ts/registry';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import './steps/index';

const uri = 'specs/journeys/multiplayer-game.feature';
const path = resolve(import.meta.dirname, '../../..', uri);

type Device = 'host' | 'guest';

const SEARCHES = new Set([
  'establishMultiplayerSearch',
  'startMultiplayerSearch',
]);

/** Records what each device does; gestures never run, cleanups are kept. */
function recordingHost(): {
  readonly host: JourneyHost;
  readonly searched: Set<Device>;
  readonly retired: () => Promise<Set<Device>>;
} {
  const searched = new Set<Device>();
  const cleanups = new Map<string, JourneyGestures>();
  const guestActs: JourneyGestures[] = [];
  let now = 0;
  const unused = (): never => {
    throw new Error('the multiplayer journey does not use this');
  };
  const record =
    (device: Device) =>
    async (name: string, gestures: JourneyGestures): Promise<void> => {
      if (SEARCHES.has(name)) searched.add(device);
      if (device === 'guest') guestActs.push(gestures);
    };
  const host: JourneyHost = {
    runId: 'cleanup',
    now: async () => now,
    elapse: async (ms) => {
      now += ms;
    },
    browser: null,
    showsPuzzleAnswers: false,
    open: async () => undefined,
    openAndChooseSettings: unused,
    openPeer: async () => undefined,
    peerDevice: {
      spaceLink: unused,
      reopen: unused,
      offline: unused,
      online: unused,
      anotherSignedInDevice: unused,
    },
    act: record('host'),
    actAsGuest: record('guest'),
    spaceLink: unused,
    openLink: unused,
    openGuest: unused,
    offline: async () => undefined,
    online: async () => undefined,
    reopen: unused,
    defer: (key, cleanup) => {
      cleanups.set(key, cleanup);
    },
    settle: (key) => {
      cleanups.delete(key);
    },
  };
  const retired = async (): Promise<Set<Device>> => {
    const devices = new Set<Device>();
    guestActs.length = 0;
    for (const cleanup of cleanups.values()) {
      if (cleanup === endMultiplayerSpace) devices.add('host');
      else await cleanup(undefined as unknown as Driver);
    }
    if (guestActs.includes(endMultiplayerSpace)) devices.add('guest');
    return devices;
  };
  return { host, searched, retired };
}

// regression: abandoned-journey-search-takes-next-match
test('every multiplayer journey retires the searches it starts', async () => {
  const { scenarios } = parseFeature(await Bun.file(path).text(), uri);
  expect(scenarios.length).toBeGreaterThan(0);
  for (const scenario of scenarios) {
    const { host, searched, retired } = recordingHost();
    for (const step of scenario.steps) {
      const found = matchStep(step.text);
      if (found.kind !== 'match')
        throw new Error(`${uri}:${step.line} ${step.text} is not bound`);
      await found.definition.body({ journey: host }, ...found.args);
    }
    expect(searched.size, scenario.name).toBeGreaterThan(0);
    const cleaned = await retired();
    for (const device of searched)
      expect(cleaned.has(device), `${scenario.name}: ${device}`).toBe(true);
  }
});
