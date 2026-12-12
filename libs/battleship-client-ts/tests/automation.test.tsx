import { afterEach, expect, test } from 'bun:test';
import { LOCK_ON_MS } from '@libs/battleship-client-ts/battleship-board';
import { battleshipGameClient } from '@libs/battleship-client-ts/battleship-game-client';
import { battleshipAutomation } from '@libs/battleship-shared-ts/battleship-automation';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { battleshipRules } from '@libs/battleship-shared-ts/battleship-rules';
import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import {
  createSolidDomDriver,
  type SolidDomDriver,
} from '@pkgs/ui-testing-solid-dom-client-ts/solid-dom-driver';

const session: { driver: SolidDomDriver | undefined } = { driver: undefined };
afterEach(async () => {
  await session.driver?.close();
  session.driver = undefined;
});

function boardDriver(
  played: string[],
  width = 390,
  position = encodeBattleshipPosition(['a1:miss', 'b2:miss'])
): SolidDomDriver {
  const time = createHarnessClock();
  const Board = battleshipGameClient.presentation.Board;
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  return createSolidDomDriver({
    clock: time.clock,
    pump: async () => {
      time.clock.advance(LOCK_ON_MS / 2);
      await Promise.resolve();
    },
    harness: {
      createRoot: () => () => (
        <I18nProvider i18n={i18n}>
          <ClockProvider clock={time.clock} timers={time.timers}>
            <ThemeProvider fixedLayout={{ width, height: 800 }}>
              <Board
                position={position}
                orientation="white"
                interactive
                sound={false}
                syncKey={0}
                hand={null}
                committed={[]}
                commitment={null}
                setup={
                  'fleet:carrier@a3h;battleship@a5h;cruiser@a7h;submarine@a9h;destroyer@h1h'
                }
                testId="board"
                onAction={(action) => played.push(action)}
              />
            </ThemeProvider>
          </ClockProvider>
        </I18nProvider>
      ),
    },
  });
}

test('the game automation fires a shot through the targeting grid', async () => {
  const played: string[] = [];
  session.driver = boardDriver(played);
  await session.driver.launch();
  await battleshipAutomation.perform(session.driver, 'board', 'e5');
  expect(played).toEqual(['e5']);
});

test('phone automation chooses Pulse inward from J10 and fires only once', async () => {
  const played: string[] = [];
  const options = battleshipGameClient.presentation.frame.options;
  let position = battleshipRules.initial();
  for (const [id, value] of [
    ['turns', 'streak'],
    ['rounds', 'powers-on'],
  ] as const) {
    const option = options.find((group) => group.id === id);
    if (option?.kind !== 'choice') throw new Error(id);
    expect(option.options.map((choice) => choice.value)).toContain(value);
    const next = battleshipRules.configuration?.apply(
      position,
      option.encode(value)
    );
    if (!next) throw new Error(value);
    position = next;
    expect(option.read(position)).toBe(value);
  }
  expect(position).toBe(encodeBattleshipPosition([], 'combo'));
  session.driver = boardDriver(played, 390, position);
  await session.driver.launch();
  await battleshipAutomation.perform(session.driver, 'board', 'pulse/j10');
  expect(played).toEqual(['pulse/j10']);
});

// regression: battleship-wide-automation-awaits-missing-region
test('a wide multiplayer board fires F2 from the full targeting grid', async () => {
  const played: string[] = [];
  session.driver = boardDriver(played, 1280);
  await session.driver.launch();
  await battleshipAutomation.perform(session.driver, 'board', 'f2');
  expect(played).toEqual(['f2']);
});

test('the presentation names the game, its sides and its ending', () => {
  const presentation = battleshipGameClient.presentation;
  expect(battleshipGameClient.id).toBe('battleship');
  expect(presentation.name()).toBe('Battleship');
  expect(presentation.canFlip).toBe(false);
  expect(presentation.SetupBoard).toBeDefined();
  expect(presentation.sideLabel('white')).toBe('Blue fleet');
  expect(presentation.sideLabel('black')).toBe('Red fleet');
  expect(presentation.endingDescription('fleet sunk')).toBe(
    'Sank the whole fleet.'
  );
  expect(presentation.endingLabel('fleet sunk')).toBe('fleet sunk');
  expect(presentation.timeoutDrawDescription?.('black')).toBe(
    'Red fleet ran out of time, but the other side cannot win.'
  );
});
