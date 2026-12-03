import { afterEach, expect, test } from 'bun:test';
import {
  STARTUP_AUTO_RELOAD_MS,
  STARTUP_CEILING_MS,
  STARTUP_SLOW_MS,
  watchStartupStall,
} from '@libs/app-root-client-ts/startup-stall';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';

afterEach(() => {
  document.body.replaceChildren();
});

function openStalled(alreadyReloaded = false) {
  const shell = document.createElement('div');
  shell.dataset['startupShell'] = '';
  document.body.append(shell);
  const time = createHarnessClock();
  const events: string[] = [];
  const listeners = new Set<() => void>();
  let attempted = alreadyReloaded;
  watchStartupStall({
    document,
    timers: time.timers,
    progress: {
      observe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    reload: () => events.push('reload'),
    autoReloadAttempted: () => attempted,
    markAutoReloadAttempted: () => {
      attempted = true;
      events.push('mark');
    },
    clearAutoReloadAttempted: () => {
      attempted = false;
      events.push('clear');
    },
  });
  const progress = () => {
    for (const listener of [...listeners]) listener();
  };
  return { shell, time, events, progress, observers: () => listeners.size };
}

// regression: splash-stuck-without-recovery
test('a startup that has not opened offers Reload without removing the splash', () => {
  const { shell, time, events } = openStalled();
  time.clock.advance(STARTUP_SLOW_MS - 1);
  expect(shell.querySelector('button')).toBeNull();
  time.clock.advance(1);
  expect(shell.classList.contains('startup-shell-slow')).toBe(true);
  expect(shell.textContent).toContain('Taking longer than usual');
  shell.querySelector<HTMLButtonElement>('button')?.click();
  expect(events).toEqual(['reload']);
});

// regression: splash-stuck-without-recovery
test('a startup still stuck later reloads itself once', () => {
  const { time, events } = openStalled();
  time.clock.advance(STARTUP_AUTO_RELOAD_MS);
  expect(events).toEqual(['mark', 'reload']);
});

test('a startup that already reloaded for a stall does not reload again', () => {
  const { shell, time, events } = openStalled(true);
  time.clock.advance(STARTUP_AUTO_RELOAD_MS);
  expect(events).toEqual([]);
  expect(shell.querySelector('button')).not.toBeNull();
});

test('an opened app is left alone and clears the reload guard', () => {
  const { shell, time, events, observers } = openStalled();
  shell.remove();
  time.clock.advance(STARTUP_AUTO_RELOAD_MS);
  expect(events).toEqual(['clear']);
  expect(observers()).toBe(0);
});

test('a failed startup keeps its failure screen', () => {
  const { shell, time, events } = openStalled();
  shell.classList.add('startup-shell-failed');
  time.clock.advance(STARTUP_AUTO_RELOAD_MS);
  expect(shell.classList.contains('startup-shell-slow')).toBe(false);
  expect(events).toEqual([]);
});

// regression: slow-startup-reloaded-while-loading
test('a startup that keeps loading is not reloaded while it progresses', () => {
  const { shell, time, events, progress } = openStalled();
  for (
    let elapsed = 0;
    elapsed < STARTUP_CEILING_MS - 5_000;
    elapsed += 5_000
  ) {
    time.clock.advance(5_000);
    progress();
  }
  expect(events).toEqual([]);
  expect(shell.classList.contains('startup-shell-slow')).toBe(false);
});

// regression: slow-startup-reloaded-while-loading
test('a startup that stops progressing reloads once the quiet window passes', () => {
  const { time, events, progress } = openStalled();
  time.clock.advance(STARTUP_AUTO_RELOAD_MS - 1);
  progress();
  time.clock.advance(STARTUP_AUTO_RELOAD_MS - 1);
  expect(events).toEqual([]);
  time.clock.advance(1);
  expect(events).toEqual(['mark', 'reload']);
});

test('a startup that progresses forever without opening still recovers at the ceiling', () => {
  const { shell, time, events, progress } = openStalled();
  for (let elapsed = 0; elapsed < STARTUP_CEILING_MS; elapsed += 5_000) {
    time.clock.advance(5_000);
    progress();
  }
  expect(events).toEqual(['mark', 'reload']);
  expect(shell.querySelector('button')).not.toBeNull();
});

test('progress after the app opened stops watching and clears the guard', () => {
  const { shell, time, events, progress, observers } = openStalled();
  time.clock.advance(1_000);
  shell.remove();
  progress();
  time.clock.advance(STARTUP_CEILING_MS);
  expect(events).toEqual(['clear']);
  expect(observers()).toBe(0);
});

test('the reload offer appears once however often progress resets the wait', () => {
  const { shell, time, progress } = openStalled();
  time.clock.advance(STARTUP_SLOW_MS);
  progress();
  time.clock.advance(STARTUP_SLOW_MS);
  expect(shell.querySelectorAll('button')).toHaveLength(1);
});
