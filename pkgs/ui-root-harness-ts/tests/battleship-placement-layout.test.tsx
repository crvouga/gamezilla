import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleshipPlacementLayout } from '@pkgs/game-board-ui-client-ts/battleship-placement-layout';
import { screen } from '@solidjs/testing-library';
import { renderUi } from './render';

test('the fleet overview cannot steal placement focus from the working grid', () => {
  renderUi(() => (
    <BattleshipPlacementLayout
      overviewLabel="Fleet overview"
      controls={<button type="button">Choose ship</button>}
      region={<button type="button">Placement area</button>}
      feedback={<p role="alert">Overlap. Choose another bow or rotate.</p>}
      working={<button type="button">Place at A1</button>}
      overview={
        <div inert>
          <button type="button">Overview A1</button>
        </div>
      }
    />
  ));
  expect(screen.getByText('Fleet overview')).toBeTruthy();
  expect(screen.getByRole('alert').closest('[inert]')).toBeNull();
  expect(screen.getByText('Overview A1').closest('[inert]')).not.toBeNull();
  expect(screen.getByText('Place at A1').closest('[inert]')).toBeNull();
  expect(screen.getByText('Choose ship').closest('[inert]')).toBeNull();
  const region = screen.getByText('Placement area');
  expect(region.closest('[inert]')).toBeNull();
  expect(
    region.compareDocumentPosition(screen.getByRole('alert')) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
});

function rule(sheet: string, head: string): string {
  const start = sheet.indexOf(head);
  if (start < 0) throw new Error(`no rule ${head}`);
  return sheet.slice(start, sheet.indexOf('}', start));
}

// regression: battleship-phone-rotate-label-clipped
test('on a phone the commands get a full row, never the strip beside the map', () => {
  const sheet = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/battleship-placement-layout/battleship-placement-layout.module.css'
    ),
    'utf8'
  );
  const wide = sheet.indexOf('@media (min-width: 640px)');
  expect(wide).toBeGreaterThan(0);
  const phone = sheet.slice(0, wide);
  expect(rule(phone, '.layout {')).toMatch(
    /grid-template-columns:\s*minmax\(0, 1fr\);/
  );
  expect(phone).not.toMatch(/14rem/);
  expect(sheet).not.toMatch(/max-width:\s*359px/);
  const map = rule(phone, '.overview {');
  expect(map).toMatch(/grid-row:\s*2;/);
  expect(map).toMatch(/justify-self:\s*center;/);
  expect(rule(phone, '.commands {')).not.toMatch(/grid-row/);
  expect(rule(sheet.slice(wide), '.layout {')).toMatch(
    /grid-template-columns:\s*20rem 14rem;/
  );
  const rotate = 121;
  for (const viewport of [360, 390]) {
    const layout = viewport - 2 * (16 + 12);
    expect(layout - (224 + 8)).toBeLessThan(rotate);
    expect(layout).toBeGreaterThanOrEqual(rotate);
  }
});
