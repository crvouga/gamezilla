import { expect, test } from 'bun:test';
import { assertGameSettings } from '@libs/game-menu-client-ts/game-settings';
import { HeartsBoard } from '@libs/hearts-client-ts/hearts-board';
import { heartsGameClient } from '@libs/hearts-client-ts/hearts-game-client';
import { heartsPreferences } from '@libs/hearts-client-ts/hearts-preferences';
import {
  preferenceKv,
  type SavedPreferences,
} from '@libs/hearts-client-ts/hearts-saved-preferences';
import { heartsSettings } from '@libs/hearts-client-ts/hearts-settings';
import { encodeHearts } from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

const CLUBS = '2C3C4C5C6C7C8C9CTCJCQCKCAC';
const MIXED = 'QS2H3H4H5H6H7H2C3C4C5C6C7C8C';
const OUT_OF_ORDER = '3C4C2C5C';
const LEADING = encodeHearts({
  deal: 4,
  phase: 'play',
  scores: [10, 20, 30, 40],
  lead: 0,
  plays: [],
  last: [0, 0, 0, 0],
});

async function board(
  saved: SavedPreferences,
  overrides: Partial<GameBoardProps>,
  played: string[] = []
) {
  const view = renderBoard(
    () => (
      <HeartsBoard
        position={heartsRules.initial()}
        orientation="white"
        interactive
        sound={false}
        syncKey={0}
        setup={null}
        hand={CLUBS}
        committed={[]}
        commitment={null}
        testId="hearts"
        onAction={(action) => played.push(action)}
        {...overrides}
      />
    ),
    { width: 390, height: 844 },
    preferenceKv(saved)
  );
  await Promise.resolve();
  await Promise.resolve();
  flush();
  return view;
}

function handOrder(): string[] {
  return [
    ...byTestId('hearts-hand').querySelectorAll<HTMLElement>('[data-card]'),
  ].map((card) => card.getAttribute('data-card') ?? '');
}

function buttonOf(testId: string): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>(
    `[data-testid="${testId}"]`
  );
  if (button === null) throw new Error(`No element ${testId}`);
  return button;
}

const marked = (card: string) =>
  byTestId(`hearts-card-${card}`).querySelector('[data-hearts-points]')
    ?.textContent ?? null;

test("the game's client defines with its settings and shared preferences", () => {
  expect(heartsGameClient.id).toBe('hearts');
  expect(() => assertGameSettings('hearts', heartsSettings)).not.toThrow();
  expect(heartsSettings.rows.map((row) => row.key)).toEqual(['table', 'hand']);
  const games = Object.values(heartsPreferences).map(
    (preference) => preference.gameId
  );
  expect(new Set(games)).toEqual(new Set(['hearts']));
});

test('penalty points are marked on cards unless turned off', async () => {
  await board({}, { hand: MIXED });
  expect(marked('QS')).toBe('+13');
  expect(marked('2H')).toBe('+1');
  expect(marked('2C')).toBeNull();
});

test('turning penalty points off leaves the cards unmarked', async () => {
  await board({ penaltyMarks: false }, { hand: MIXED });
  expect(marked('QS')).toBeNull();
  expect(marked('2H')).toBeNull();
});

test('deal points are shown at each seat unless turned off', async () => {
  await board({}, { position: LEADING });
  expect(byTestId('hearts-seat-blue').textContent).toContain('Deal points 0');
});

test('turning deal points off hides them from every seat', async () => {
  await board({ dealPoints: false }, { position: LEADING });
  expect(byTestId('hearts-seat-blue').textContent).toContain('Score 40');
  expect(byTestId('hearts-seat-blue').textContent).not.toContain('Deal points');
});

test('cards that cannot be played go to the end of the hand unless turned off', async () => {
  const first = await board({}, { position: LEADING, hand: OUT_OF_ORDER });
  expect(handOrder()).toEqual(['2C', '3C', '4C', '5C']);
  first.unmount();
  await board(
    { playableFirst: false },
    {
      position: LEADING,
      hand: OUT_OF_ORDER,
    }
  );
  expect(handOrder()).toEqual(['3C', '4C', '2C', '5C']);
});

test('a card is played at once unless confirmation is on', async () => {
  const played: string[] = [];
  await board({}, { position: LEADING }, played);
  expect(document.querySelector('[data-testid="hearts-play"]')).toBeNull();
  fireEvent.click(byTestId('hearts-card-2C'));
  expect(played).toEqual(['2C']);
});

test('with confirmation on, a card is picked first and played at its table position', async () => {
  const played: string[] = [];
  await board({ confirmPlay: true }, { position: LEADING }, played);
  const play = () => buttonOf('hearts-play');
  expect(play().disabled).toBe(true);
  fireEvent.click(byTestId('hearts-card-2C'));
  flush();
  expect(played).toEqual([]);
  expect(byTestId('hearts-card-2C').getAttribute('aria-pressed')).toBe('true');
  expect(play().disabled).toBe(false);
  expect(play().closest('[data-position]')?.getAttribute('data-position')).toBe(
    'bottom'
  );
  fireEvent.click(play());
  expect(played).toEqual(['2C']);
});

test('with confirmation on, pressing the picked card again puts it back', async () => {
  const played: string[] = [];
  await board({ confirmPlay: true }, { position: LEADING }, played);
  fireEvent.click(byTestId('hearts-card-2C'));
  flush();
  fireEvent.click(byTestId('hearts-card-2C'));
  flush();
  expect(byTestId('hearts-card-2C').getAttribute('aria-pressed')).toBe('false');
  expect(buttonOf('hearts-play').disabled).toBe(true);
  expect(played).toEqual([]);
});

test('confirmation never changes how cards are passed', async () => {
  const played: string[] = [];
  await board({ confirmPlay: true }, {}, played);
  expect(document.querySelector('[data-testid="hearts-play"]')).toBeNull();
  for (const card of ['AC', 'KC', 'QC'])
    fireEvent.click(byTestId(`hearts-card-${card}`));
  flush();
  fireEvent.click(byTestId('hearts-pass'));
  expect(played).toEqual(['QCKCAC']);
});
