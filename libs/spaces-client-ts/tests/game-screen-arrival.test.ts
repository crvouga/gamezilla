import { expect, test } from 'bun:test';
import { createScreenArrival } from '@libs/spaces-client-ts/use-game-screen';
import { createRoot, createSignal, flush } from 'solid-js';

function watchArrival(first: string) {
  const [screen, setScreen] = createSignal(first);
  const arrival = createRoot(() => createScreenArrival(screen));
  return {
    arrival,
    show: (next: string): void => {
      setScreen(next);
      flush();
    },
  };
}

test('the screen shown when the menu opens is restored, not chosen', () => {
  expect(watchArrival('vs-bot').arrival()).toBe('restored');
});

test('a screen reached from the choices on this device is chosen', () => {
  const menu = watchArrival('home');
  menu.show('vs-bot');
  expect(menu.arrival()).toBe('chosen');
  menu.show('vs-bot');
  expect(menu.arrival()).toBe('chosen');
});

test('a screen followed from another device restores its current game instead of opening fresh setup', () => {
  const [screen, setScreen] = createSignal('home');
  const arrival = createRoot(() => createScreenArrival(screen, () => false));
  setScreen('vs-bot');
  flush();
  expect(arrival()).toBe('restored');
});
