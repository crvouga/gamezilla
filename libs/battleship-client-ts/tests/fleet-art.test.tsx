import { expect, test } from 'bun:test';
import { BattleshipShipsLayer } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import {
  AFLOAT_PAINT,
  FLAGSHIP,
  FLEET_COLORS,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';
import { renderBoard } from './render';

const FLEET_SHIPS = [
  {
    ship: 'battleship',
    col: 3,
    row: 6,
    length: 4,
    orientation: 'h',
    state: 'afloat',
  },
  {
    ship: 'carrier',
    col: 8,
    row: 4,
    length: 5,
    orientation: 'v',
    state: 'afloat',
  },
  {
    ship: 'destroyer',
    col: 0,
    row: 0,
    length: 2,
    orientation: 'h',
    state: 'afloat',
  },
] as const;

function renderFleet() {
  return renderBoard(() => (
    <>
      <GameTile motif="fleet" size="hero" />
      <BattleshipShipsLayer
        columns={5}
        rows={5}
        origin={{ col: 5, row: 5 }}
        ships={[...FLEET_SHIPS]}
      />
    </>
  )).container;
}

test('fleet miniature uses the live hull, deck, bridge and chart palette', () => {
  const container = renderFleet();
  const tile = container.querySelector('[data-motif="fleet"]');
  const hull = container.querySelector<HTMLElement>(
    '[data-ship-class="battleship"]'
  );
  for (const surface of [tile, hull]) {
    expect(
      surface?.querySelector(`path[d="${FLAGSHIP.hull}"]`)
    ).toHaveAttribute('fill', AFLOAT_PAINT.hull);
    expect(
      surface?.querySelector(`path[d="${FLAGSHIP.deck}"]`)
    ).toHaveAttribute('fill', AFLOAT_PAINT.deck);
    expect(surface?.querySelector(`path[d="${FLAGSHIP.bridge}"]`)).toBeTruthy();
  }
  expect(tile?.querySelector('rect:nth-of-type(2)')).toHaveAttribute(
    'fill',
    FLEET_COLORS.water
  );
  expect(tile?.querySelector('circle')).toHaveAttribute(
    'fill',
    FLEET_COLORS.hit
  );
});

test('fleet hulls are pinned to their true board coordinates', () => {
  const container = renderFleet();
  expect(container.querySelectorAll('[data-ship-class]')).toHaveLength(2);
  expect(
    container
      .querySelector<HTMLElement>('[data-ship-class="battleship"]')
      ?.style.getPropertyValue('--ship-col')
  ).toBe('-2');
  expect(
    container
      .querySelector<HTMLElement>('[data-ship-class="carrier"]')
      ?.style.getPropertyValue('--ship-row')
  ).toBe('-1');
});
