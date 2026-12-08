import { expect, test } from 'bun:test';
import { shotGridCells } from '@libs/battleship-client-ts/battleship-grid-cells';
import { BattleshipTargetGrid } from '@libs/battleship-client-ts/battleship-target-grid';
import { BattleshipRegionOverview } from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import { screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

// regression: battleship-overview-hides-shot-outcomes
test('every target cell exposes its shot outcome directly without changing a working area', () => {
  const [cells, setCells] = createSignal(
    shotGridCells({
      shots: [
        { cell: 'a1', outcome: 'miss' },
        { cell: 'f10', outcome: 'hit' },
        { cell: 'g10', outcome: 'sunk', ship: 'destroyer' },
      ],
      interactive: true,
      aiming: null,
    })
  );
  renderBoard(() => (
    <BattleshipTargetGrid
      label="Targeting"
      testId="outcomes"
      cells={cells()}
      inspect={false}
      onAim={() => {}}
    />
  ));
  expect(byTestId('outcomes-target-a1').getAttribute('aria-label')).toBe(
    'A1: miss'
  );
  expect(byTestId('outcomes-target-f10').getAttribute('aria-label')).toBe(
    'F10: hit, sunk Destroyer'
  );
  expect(byTestId('outcomes-target-g10').getAttribute('aria-label')).toBe(
    'G10: hit, sunk Destroyer, latest shot'
  );
  setCells(
    shotGridCells({
      shots: [{ cell: 'j10', outcome: 'miss' }],
      interactive: false,
      aiming: null,
    })
  );
  flush();
  expect(byTestId('outcomes-target-j10').getAttribute('aria-label')).toBe(
    'J10: miss, latest shot'
  );
});

// regression: battleship-region-description-unsupported-aria
test('region outcomes use a linked accessible description', () => {
  renderBoard(() => (
    <BattleshipRegionOverview
      label="Choose a region"
      region={0}
      regions={['A1–E2', 'F1–J2']}
      descriptions={['A1: miss, latest shot', 'No shots in this region']}
      onRegion={() => {}}
      testId="linked-outcomes"
      overview={<div />}
    />
  ));
  const region = byTestId('linked-outcomes-area-0');
  const descriptionId = region.getAttribute('aria-describedby');
  expect(descriptionId).toBeTruthy();
  expect(document.getElementById(descriptionId ?? '')?.textContent).toBe(
    'A1: miss, latest shot'
  );
  expect(
    screen.getByRole('button', { description: 'A1: miss, latest shot' })
  ).toBe(region);
});
