import { expect, test } from 'bun:test';
import { BattleshipTargetGrid } from '@libs/battleship-client-ts/battleship-target-grid';
import { fireEvent } from '@solidjs/testing-library';
import { byTestId, renderBoard } from './render';

// regression: battleship-default-precision-loses-whole-field
test('default aiming keeps all 100 outcomes directly interactive without spending a shot', () => {
  const aims: string[] = [];
  const cells = Array.from({ length: 100 }, (_, n) => ({
    id: `${String.fromCharCode(97 + (n % 10))}${Math.floor(n / 10) + 1}`,
    glyph: n === 0 ? '○' : '',
    label: n === 0 ? 'A1: miss' : 'Untried',
    tone: 'open' as const,
    enabled: n !== 0,
  }));
  renderBoard(() => {
    return (
      <BattleshipTargetGrid
        label="Targeting"
        testId="precise"
        cells={cells}
        onAim={(cell) => {
          aims.push(cell);
        }}
      />
    );
  });
  expect(
    byTestId('precise-target-grid').querySelectorAll('[data-cell]')
  ).toHaveLength(100);
  expect(
    document.querySelector('[data-testid="precise-aim-grid"]') === null
  ).toBe(true);
  fireEvent.click(byTestId('precise-target-a1'));
  expect(aims).toEqual([]);
  fireEvent.click(byTestId('precise-target-b1'));
  expect(aims).toEqual(['b1']);
  expect(byTestId('precise-target-a1').getAttribute('aria-label')).toBe(
    'A1: miss'
  );
  fireEvent.click(byTestId('precise-target-j10'));
  expect(aims).toEqual(['b1', 'j10']);
});
