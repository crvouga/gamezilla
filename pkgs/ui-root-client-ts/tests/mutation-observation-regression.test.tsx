import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  type UseMutationLifecycleResult,
  useMutationLifecycle,
} from '@pkgs/ui-root-client-ts/mutation-lifecycle';
import { render } from '@solidjs/testing-library';

// regression: mutation-observation-never-settles
test('an uncertain choice stops spinning and checking it does not submit again', async () => {
  const { clock, timers } = createHarnessClock();
  let finish: () => void = () => {};
  let calls = 0;
  const operation = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let lifecycle: UseMutationLifecycleResult | undefined;
  const life = (): UseMutationLifecycleResult =>
    present(lifecycle, 'mutation lifecycle');
  const Probe = () => {
    lifecycle = useMutationLifecycle({
      operation: () => {
        calls++;
        return operation;
      },
    });
    return null;
  };
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <Probe />
    </ClockProvider>
  ));
  const first = life().run();
  for (let turn = 0; turn < 8; turn++) await Promise.resolve();
  clock.advance(15_000);
  for (let turn = 0; turn < 8; turn++) await Promise.resolve();
  try {
    expect(life().phase()).toBe('error');
    expect(life().error()?.name).toBe('MutationOutcomeUnknownError');
    life().reset();
    const checking = life().run();
    expect(calls).toBe(1);
    finish();
    await Promise.all([first, checking]);
    expect(life().phase()).toBe('success');
    expect(clock.pendingOneShotCount()).toBe(0);
  } finally {
    finish();
    await first;
    view.unmount();
  }
});
