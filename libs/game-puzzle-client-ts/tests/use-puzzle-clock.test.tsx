import { afterEach, expect, test } from 'bun:test';
import { usePuzzleClock } from '@libs/game-puzzle-client-ts/use-puzzle-clock';
import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';
import { SpaceOpenRoomsStoreProvider } from '@libs/spaces-client-ts/space-open-rooms-store';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { cleanup } from '@solidjs/testing-library';
import {
  type Accessor,
  createRenderEffect,
  createSignal,
  flush,
  Show,
} from 'solid-js';

afterEach(cleanup);

const STARTED_AT_MS = 1_000;

type Harness = ReturnType<typeof createHarnessClock>;

function advance(harness: Harness, ms: number): void {
  for (let passed = 0; passed < ms; passed += 250) {
    harness.clock.advance(250);
    flush();
  }
}

function ClockProbe(props: {
  status: Accessor<PuzzlePlayStatus>;
  endedAtMs: Accessor<number | null>;
  seen: (number | null)[];
}) {
  const clock = usePuzzleClock({
    puzzleId: () => 'p1',
    status: props.status,
    startedAtMs: () => STARTED_AT_MS,
    endedAtMs: props.endedAtMs,
  });
  createRenderEffect(clock.elapsedMs, (elapsed) => {
    props.seen.push(elapsed);
  });
  return null;
}

function renderClock(harness: Harness) {
  const [looking, setLooking] = createSignal(true);
  const [status, setStatus] = createSignal<PuzzlePlayStatus>('solving');
  const [endedAtMs, setEndedAtMs] = createSignal<number | null>(null);
  const seen: (number | null)[] = [];
  renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <SpaceOpenRoomsStoreProvider>
        <Show when={looking()}>
          <ClockProbe status={status} endedAtMs={endedAtMs} seen={seen} />
        </Show>
      </SpaceOpenRoomsStoreProvider>
    </ClockProvider>
  ));
  flush();
  return { seen, setLooking, setStatus, setEndedAtMs };
}

test('publishes the elapsed time once per visible second, not once per tick', () => {
  const harness = createHarnessClock({ startMs: STARTED_AT_MS });
  const { seen } = renderClock(harness);
  advance(harness, 3_000);
  expect(seen).toEqual([0, 1_000, 2_000, 3_000]);
});

test('the clock pauses while the person is away and picks up where it was', () => {
  const harness = createHarnessClock({ startMs: STARTED_AT_MS });
  const { seen, setLooking } = renderClock(harness);
  advance(harness, 3_000);
  setLooking(false);
  flush();
  advance(harness, 600_000);
  setLooking(true);
  flush();
  advance(harness, 2_000);
  expect(seen.at(-1)).toBe(5_000);
  expect(seen).not.toContain(603_000);
});

test('a finished puzzle keeps the time its clock showed, not the time away', () => {
  const harness = createHarnessClock({ startMs: STARTED_AT_MS });
  const { seen, setLooking, setStatus, setEndedAtMs } = renderClock(harness);
  advance(harness, 2_000);
  setLooking(false);
  flush();
  advance(harness, 60_000);
  setLooking(true);
  flush();
  advance(harness, 2_000);
  setStatus('solved');
  setEndedAtMs(harness.clock.now());
  flush();
  advance(harness, 5_000);
  expect(seen.at(-1)).toBe(4_000);
});
