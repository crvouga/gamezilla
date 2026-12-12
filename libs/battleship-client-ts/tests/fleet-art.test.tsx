import { expect, test } from 'bun:test';
import { BattleshipShipsLayer } from '@pkgs/game-board-ui-client-ts/battleship-ships';
import {
  AFLOAT_PAINT,
  FLAGSHIP,
  FLEET_COLORS,
} from '@pkgs/game-ui-client-ts/fleet-art';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { renderBoard } from './render';

test('fleet miniature uses the live hull, deck, bridge and chart palette', () => {
  const { container } = renderBoard(() => (
    <>
      <GameTile motif="fleet" size="hero" />
      <BattleshipShipsLayer
        columns={5}
        rows={5}
        origin={{ col: 5, row: 5 }}
        ships={[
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
        ]}
      />
    </>
  ));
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
  expect(container.querySelectorAll('[data-ship-class]')).toHaveLength(2);
  expect(hull?.style.getPropertyValue('--ship-col')).toBe('-2');
  expect(
    container
      .querySelector<HTMLElement>('[data-ship-class="carrier"]')
      ?.style.getPropertyValue('--ship-row')
  ).toBe('-1');
});
