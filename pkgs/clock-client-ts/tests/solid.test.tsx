import { describe, expect, test } from 'bun:test';
import {
  ClockProvider,
  useClock,
  useOptionalFramePort,
  useOptionalVisibilityPort,
  useTimers,
} from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { render, screen } from '@solidjs/testing-library';
import { createSignal, onCleanup } from 'solid-js';

function Probe() {
  useClock();
  return <span />;
}

function renderProbe() {
  return render(() => <Probe />);
}

describe('ClockProvider (solid)', () => {
  test('exposes injected clock and timers', () => {
    const harness = createHarnessClock({ startMs: 5_000 });
    function Ticker() {
      const clock = useClock();
      const timers = useTimers();
      const [now, setNow] = createSignal(clock.now());
      const handle = timers.setInterval(() => setNow(clock.now()), 1_000);
      onCleanup(() => timers.clearInterval(handle));
      return <output>{now()}</output>;
    }
    render(() => (
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <Ticker />
      </ClockProvider>
    ));
    expect(screen.getByRole('status')).toHaveTextContent('5000');
    harness.clock.advance(2_000);
    expect(screen.getByRole('status')).toHaveTextContent('7000');
  });

  test('throws without a provider', () => {
    expect(() => renderProbe()).toThrow('Clock: provider missing');
  });

  test('optional frame and visibility ports return undefined without a provider', () => {
    let frame: ReturnType<typeof useOptionalFramePort> = undefined;
    let visibility: ReturnType<typeof useOptionalVisibilityPort> = undefined;
    function OptionalProbe() {
      frame = useOptionalFramePort();
      visibility = useOptionalVisibilityPort();
      return <span data-testid="optional-probe" />;
    }
    render(() => <OptionalProbe />);
    expect(screen.getByTestId('optional-probe')).toBeTruthy();
    expect(frame).toBeUndefined();
    expect(visibility).toBeUndefined();
  });
});
