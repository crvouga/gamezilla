import { expect, test } from 'bun:test';
import '@libs/runtime-harness-ts/recover-game-session-journey.steps';
import type { JourneyWorld } from '@libs/runtime-harness-ts/journey-types';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { matchStep } from '@pkgs/gherkin-shared-ts/registry';
import {
  loadingScreen,
  unfinishedSetupHost,
} from './loading-permission-screen';

test('the recovered Pong setup can register its back control after reopening', async () => {
  const { ui } = loadingScreen();
  const get = ui.get.bind(ui);
  const bot = Handles.gameChoice('vs-bot');
  let screen = 'restoring';
  function visible(id: string): boolean {
    return (
      (id === Handles.navBack && screen === 'friend') ||
      (id === bot && screen === 'choices') ||
      (id === 'game-session-start' && screen === 'bot')
    );
  }
  ui.get = (id) => {
    const node = get(id);
    return {
      ...node,
      isVisible: async () => visible(id),
      wait: async (state, options) => {
        expect(state).toBe('visible');
        if (screen === 'restoring') screen = 'friend';
        expect([id, ...(options?.visibleOr ?? [])].some(visible)).toBe(true);
      },
      tap: async () => {
        expect(visible(id)).toBe(true);
        screen = id === Handles.navBack ? 'choices' : 'bot';
      },
      expect: {
        ...node.expect,
        visible: async () => {
          expect(visible(id)).toBe(true);
        },
      },
    };
  };
  const step = matchStep('they can start Pong against a bot');
  if (step.kind !== 'match') throw new Error('Missing Pong recovery step');
  const world: JourneyWorld = {
    journey: unfinishedSetupHost({ elapsed: 0 }, async (_name, gesture) =>
      gesture(ui)
    ),
  };
  await step.definition.body(world);
  expect(screen).toBe('bot');
});
