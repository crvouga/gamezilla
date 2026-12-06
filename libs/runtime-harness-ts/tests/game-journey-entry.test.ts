import { expect, test } from 'bun:test';
import { startGameSession } from '@libs/runtime-harness-ts/game-session-journey';
import { openMultiplayerJourney } from '@libs/runtime-harness-ts/multiplayer-journey';
import { offerPong } from '@libs/runtime-harness-ts/recover-game-session-journey.steps';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

function device(
  initial: string,
  transitions: Record<string, string>,
  choiceAfterPaint?: string
) {
  let screen = initial;
  const taps: string[] = [];
  const unused = (): never => {
    throw new Error('Unexpected gesture');
  };
  const visible = (id: string): boolean =>
    id === Handles.spaceClose ||
    id === Handles.spaceCreate ||
    id === Handles.tabSpaces ||
    id === screen ||
    (id === Handles.navBack && screen === 'play-friend-mode');
  const wait = async (id: string): Promise<void> => {
    screen = transitions[id] ?? screen;
    expect(visible(id) || id === Handles.spacesListReady).toBe(true);
  };
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: unused,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      wait: () => wait(id),
      isVisible: async () => visible(id),
      text: unused,
      tap: async () => {
        taps.push(id);
        if (id === choiceAfterPaint && !visible(id)) await wait(id);
        screen = transitions[id] ?? screen;
      },
      expect: { visible: () => wait(id), hidden: async () => {}, text: unused },
    }),
  };
  return { ui, taps };
}

test('multiplayer opens when the Chess choices mount after Chess is tapped', async () => {
  const choice = Handles.gameChoice('multiplayer');
  const { ui, taps } = device(
    'space-games',
    {
      [Handles.gameMenu('chess')]: 'loading-chess',
      [choice]: choice,
    },
    choice
  );
  expect(await ui.get(choice).isVisible()).toBe(false);
  await openMultiplayerJourney(ui);
  expect(taps).toContain(choice);
});

test('Pong recovery waits for the restored friend entry before going back', async () => {
  const choice = Handles.gameChoice('vs-bot');
  const { ui, taps } = device('loading-pong', {
    'play-friend-mode': 'play-friend-mode',
    [Handles.navBack]: choice,
    'game-session-start': 'game-session-start',
  });
  await offerPong(ui);
  expect(taps).toEqual([Handles.navBack, choice]);
});

test('offline start uses device connectivity when the bot setup has no connection notice', async () => {
  const { ui, taps } = device(Handles.statusConnectionMissing, {});
  await startGameSession(ui);
  expect(taps).toEqual(['game-session-start']);
});
