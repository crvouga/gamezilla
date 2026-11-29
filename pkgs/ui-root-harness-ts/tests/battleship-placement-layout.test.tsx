import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BattleshipPlacementLayout } from '@pkgs/ui-root-client-ts/battleship-placement-layout';
import { screen } from '@solidjs/testing-library';
import { renderUi } from './render';

test('the fleet overview cannot steal placement focus from the working grid', () => {
  // regression: battleship-placement-detached-overview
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

/** The body of the first rule opened by `head` in `sheet`. */
function rule(sheet: string, head: string): string {
  const start = sheet.indexOf(head);
  if (start < 0) throw new Error(`no rule ${head}`);
  return sheet.slice(start, sheet.indexOf('}', start));
}

// regression: battleship-phone-rotate-label-clipped — on a phone the
// commands (Rotate, Remove) shared a row with the 14rem map of regions and
// got what was left beside it: the layout's width less 232px. On the set-up
// screen (28px of padding each side) that was 102px on a 390px phone and
// 72px on a 360px one, so "Rotate down" (121px) read "otate dow". Under
// 640px every part is a row of the layout's full width: the ship, the map,
// then the commands directly above the guidance and the grid they act on.
test('on a phone the commands get a full row, never the strip beside the map', () => {
  const sheet = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/battleship-placement-layout/battleship-placement-layout.module.css'
    ),
    'utf8'
  );
  const wide = sheet.indexOf('@media (min-width: 640px)');
  expect(wide).toBeGreaterThan(0);
  const phone = sheet.slice(0, wide);
  expect(rule(phone, '.layout {')).toMatch(
    /grid-template-columns:\s*minmax\(0, 1fr\);/
  );
  // No fixed column beside the commands, and no rule that puts them back.
  expect(phone).not.toMatch(/14rem/);
  expect(sheet).not.toMatch(/max-width:\s*359px/);
  // The map takes the second row, under the ship, centred; the commands,
  // the guidance and the grid follow it in the order they are written.
  const map = rule(phone, '.overview {');
  expect(map).toMatch(/grid-row:\s*2;/);
  expect(map).toMatch(/justify-self:\s*center;/);
  expect(rule(phone, '.commands {')).not.toMatch(/grid-row/);
  // A desktop keeps its two columns: the tools beside the map.
  expect(rule(sheet.slice(wide), '.layout {')).toMatch(
    /grid-template-columns:\s*20rem 14rem;/
  );
  // The room the set-up screen leaves the layout, and the strip the
  // commands had beside the 224px map and its 8px gap.
  const rotate = 121;
  for (const viewport of [360, 390]) {
    const layout = viewport - 2 * (16 + 12);
    expect(layout - (224 + 8)).toBeLessThan(rotate);
    expect(layout).toBeGreaterThanOrEqual(rotate);
  }
});
