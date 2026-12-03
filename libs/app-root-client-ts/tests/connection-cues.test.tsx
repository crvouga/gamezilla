import { afterEach, describe, expect, test } from 'bun:test';
import type { ConnectionCause } from '@libs/app-root-client-ts/connection-cause';
import {
  CONNECTION_SETTLE_MS,
  createSettledConnectionCause,
} from '@libs/app-root-client-ts/connection-settle';
import {
  hearConnection,
  useConnectionCues,
} from '@libs/app-root-client-ts/use-connection-cues';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function mountConnection(initial: ConnectionCause) {
  const time = createHarnessClock();
  const [raw, writeRaw] = createSignal<ConnectionCause>(initial);
  const cues: UiCue[] = [];
  function Probe() {
    const settled = createSettledConnectionCause(raw);
    useConnectionCues(raw, settled);
    return null;
  }
  render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <UiCueProvider value={(cue) => cues.push(cue)}>
        <Probe />
      </UiCueProvider>
    </ClockProvider>
  ));
  return {
    cues,
    become: (next: ConnectionCause) => {
      writeRaw(next);
      flush();
    },
    wait: (ms: number) => {
      time.clock.advance(ms);
      flush();
    },
  };
}

describe('a connection that goes missing and comes back', () => {
  test('is heard missing once it has lasted, and heard back when it returns', () => {
    const view = mountConnection('connected');
    view.become('unreachable');
    expect(view.cues).toEqual([]);
    view.wait(CONNECTION_SETTLE_MS);
    expect(view.cues).toEqual(['connection-lost']);
    view.become('connected');
    expect(view.cues).toEqual(['connection-lost', 'connection-restored']);
  });

  test('is heard for a device that went offline as well as a product out of reach', () => {
    const view = mountConnection('connected');
    view.become('deviceOffline');
    view.wait(CONNECTION_SETTLE_MS);
    view.become('connected');
    expect(view.cues).toEqual(['connection-lost', 'connection-restored']);
  });

  test('is never heard for a blip that returns within the settle time', () => {
    const view = mountConnection('connected');
    view.become('unreachable');
    view.wait(CONNECTION_SETTLE_MS - 1);
    view.become('connected');
    view.wait(CONNECTION_SETTLE_MS * 2);
    expect(view.cues).toEqual([]);
  });

  test('is never heard when the app opens with no connection or while probing', () => {
    const view = mountConnection('unreachable');
    view.wait(CONNECTION_SETTLE_MS * 2);
    view.become('checking');
    view.become('connected');
    view.wait(CONNECTION_SETTLE_MS);
    expect(view.cues).toEqual([]);
  });

  test('is heard missing again after it came back', () => {
    const view = mountConnection('connected');
    view.become('unreachable');
    view.wait(CONNECTION_SETTLE_MS);
    view.become('connected');
    view.become('deviceOffline');
    view.wait(CONNECTION_SETTLE_MS);
    expect(view.cues).toEqual([
      'connection-lost',
      'connection-restored',
      'connection-lost',
    ]);
  });
});

describe("a person's own choice to work offline", () => {
  test('is never heard as a missing connection or as one coming back', () => {
    const view = mountConnection('connected');
    view.become('workingOffline');
    view.wait(CONNECTION_SETTLE_MS * 2);
    view.become('connected');
    view.wait(CONNECTION_SETTLE_MS);
    expect(view.cues).toEqual([]);
  });

  test('hides nothing that goes missing afterwards', () => {
    const view = mountConnection('workingOffline');
    view.become('connected');
    view.become('deviceOffline');
    view.wait(CONNECTION_SETTLE_MS);
    view.become('connected');
    expect(view.cues).toEqual(['connection-lost', 'connection-restored']);
  });

  test('keeps a connection still missing after the choice ends quiet until it returns', () => {
    const view = mountConnection('connected');
    view.become('workingOffline');
    view.become('deviceOffline');
    view.wait(CONNECTION_SETTLE_MS);
    view.become('connected');
    expect(view.cues).toEqual(['connection-restored']);
  });
});

describe('what a change of connection means for the ear', () => {
  test('only a settled change after a heard connection is announced', () => {
    expect(hearConnection('unknown', 'connected', 'connected')).toEqual({
      heard: 'connected',
      cue: undefined,
    });
    expect(hearConnection('connected', 'unreachable', 'unreachable')).toEqual({
      heard: 'missing',
      cue: 'connection-lost',
    });
    expect(hearConnection('missing', 'connected', 'connected')).toEqual({
      heard: 'connected',
      cue: 'connection-restored',
    });
    expect(hearConnection('missing', 'unreachable', 'connected')).toEqual({
      heard: 'missing',
      cue: undefined,
    });
    expect(hearConnection('unknown', 'unreachable', 'unreachable')).toEqual({
      heard: 'unknown',
      cue: undefined,
    });
    expect(hearConnection('connected', 'checking', 'checking')).toEqual({
      heard: 'connected',
      cue: undefined,
    });
  });
});
