import { afterEach, expect, test } from 'bun:test';
import {
  STARTUP_AUTO_RELOAD_MS,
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
  let attempted = alreadyReloaded;
  watchStartupStall({
    document,
    timers: time.timers,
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
  return { shell, time, events };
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
  const { shell, time, events } = openStalled();
  shell.remove();
  time.clock.advance(STARTUP_AUTO_RELOAD_MS);
  expect(events).toEqual(['clear', 'clear']);
});

test('a failed startup keeps its failure screen', () => {
  const { shell, time, events } = openStalled();
  shell.classList.add('startup-shell-failed');
  time.clock.advance(STARTUP_AUTO_RELOAD_MS);
  expect(shell.classList.contains('startup-shell-slow')).toBe(false);
  expect(events).toEqual([]);
});
