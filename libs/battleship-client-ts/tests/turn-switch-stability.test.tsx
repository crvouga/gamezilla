import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleshipBoard } from '@libs/battleship-client-ts/battleship-board';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { cleanup } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderBoard } from './render';

afterEach(cleanup);

const FLEET =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';

const MIDGAME = encodeBattleshipPosition(['f10:hit', 'a2:miss']);
const WON_SHOTS = [
  'f2:hit',
  'a2:miss',
  'g2:hit',
  'b2:miss',
  'h2:hit',
  'c2:miss',
  'i2:hit',
  'd2:miss',
  'j2:sunk:carrier',
  'e2:miss',
  'f4:hit',
  'f2:miss',
  'g4:hit',
  'g2:miss',
  'h4:hit',
  'h2:miss',
  'i4:sunk:battleship',
  'i2:miss',
  'f6:hit',
  'j2:miss',
  'g6:hit',
  'a4:miss',
  'h6:sunk:cruiser',
  'b4:miss',
  'f8:hit',
  'c4:miss',
  'g8:hit',
  'd4:miss',
  'h8:sunk:submarine',
  'e4:miss',
  'f10:hit',
  'f4:miss',
  'g10:sunk:destroyer',
] as const;

test('active seated play keeps the confirmation slot mounted across turn switches', () => {
  const [interactive, setInteractive] = createSignal(true);
  renderBoard(
    () => (
      <BattleshipBoard
        position={MIDGAME}
        orientation="white"
        interactive={interactive()}
        sound={false}
        syncKey={0}
        setup={FLEET}
        hand={null}
        committed={[]}
        commitment={null}
        testId="turns"
        onAction={() => undefined}
      />
    ),
    1440
  );

  const slot = () =>
    document.querySelector('[data-component="BattleshipConfirmationSlot"]');
  expect(slot()).not.toBeNull();
  expect(
    document.querySelector('[data-testid="turns-confirmation"]')
  ).not.toBeNull();
  expect(document.querySelector('[data-testid="turns-hint"]')).not.toBeNull();

  setInteractive(false);
  flush();

  expect(slot()).not.toBeNull();
  expect(
    document.querySelector('[data-testid="turns-confirmation"]')
  ).toBeNull();
  expect(document.querySelector('[data-testid="turns-hint"]')).toBeNull();

  setInteractive(true);
  flush();

  expect(slot()).not.toBeNull();
  expect(
    document.querySelector('[data-testid="turns-confirmation"]')
  ).not.toBeNull();
});

test('phone seated play keeps the confirmation slot mounted across turn switches', () => {
  const [interactive, setInteractive] = createSignal(true);
  renderBoard(
    () => (
      <BattleshipBoard
        position={MIDGAME}
        orientation="white"
        interactive={interactive()}
        sound={false}
        syncKey={0}
        setup={FLEET}
        hand={null}
        committed={[]}
        commitment={null}
        testId="phone-turns"
        onAction={() => undefined}
      />
    ),
    390
  );

  const slot = () =>
    document.querySelector('[data-component="BattleshipConfirmationSlot"]');
  expect(slot() !== null).toBe(true);
  expect(
    document.querySelector('[data-testid="phone-turns-hint"]') !== null
  ).toBe(true);

  setInteractive(false);
  flush();

  expect(slot() !== null).toBe(true);
  expect(
    document.querySelector('[data-testid="phone-turns-hint"]') === null
  ).toBe(true);

  setInteractive(true);
  flush();

  expect(slot() !== null).toBe(true);
  expect(
    document.querySelector('[data-testid="phone-turns-hint"]') !== null
  ).toBe(true);
});

test('seated play keeps the confirmation slot mounted when the game finishes', () => {
  const [position, setPosition] = createSignal(MIDGAME);
  const [interactive, setInteractive] = createSignal(true);
  renderBoard(
    () => (
      <BattleshipBoard
        position={position()}
        orientation="white"
        interactive={interactive()}
        sound={false}
        syncKey={0}
        setup={FLEET}
        hand={null}
        committed={[]}
        commitment={null}
        testId="finish"
        onAction={() => undefined}
      />
    ),
    1440
  );

  const slot = () =>
    document.querySelector('[data-component="BattleshipConfirmationSlot"]');
  expect(slot()).not.toBeNull();
  expect(
    document.querySelector('[data-testid="finish-confirmation"]')
  ).not.toBeNull();

  setPosition(encodeBattleshipPosition(WON_SHOTS));
  setInteractive(false);
  flush();

  expect(slot()).not.toBeNull();
  expect(
    document.querySelector('[data-testid="finish-confirmation"]')
  ).toBeNull();
});

test('a seated player whose setup has not arrived keeps the slot once they have had a turn', () => {
  const [interactive, setInteractive] = createSignal(true);
  renderBoard(
    () => (
      <BattleshipBoard
        position={MIDGAME}
        orientation="white"
        interactive={interactive()}
        sound={false}
        syncKey={0}
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        testId="arriving"
        onAction={() => undefined}
      />
    ),
    1440
  );
  const slot = () =>
    document.querySelector('[data-component="BattleshipConfirmationSlot"]');
  expect(slot()).not.toBeNull();

  setInteractive(false);
  flush();

  expect(slot()).not.toBeNull();
});

test('spectators do not reserve an empty confirmation slot', () => {
  renderBoard(
    () => (
      <BattleshipBoard
        position={MIDGAME}
        orientation="white"
        interactive={false}
        sound={false}
        syncKey={0}
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        testId="watch"
        onAction={() => undefined}
      />
    ),
    1440
  );
  expect(
    document.querySelector('[data-component="BattleshipConfirmationSlot"]')
  ).toBeNull();
});

test('the confirmation slot reserves the control height and finished boards keep the same room in CSS', () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../../pkgs/game-board-ui-client-ts/src/battleship-target-layout/battleship-target-layout.module.css'
    ),
    'utf8'
  );
  expect(css).toMatch(
    /\.confirmationSlot\s*\{[^}]*min-block-size:\s*var\(--ui-control-size-md\);/s
  );
  expect(css).not.toMatch(/\.whole\[data-finished="true"\]/);
});
