import { expect, test } from 'bun:test';
import { Tooltip } from '@pkgs/ui-root-client-ts/tooltip';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';

// regression: floating-tooltip-shifts-layout-on-open
test('opening a floating tooltip carries it to its button without moving its layout box', () => {
  const mounted = renderUi(() => (
    <Tooltip floating label="Shuffle rack">
      <button type="button">Shuffle</button>
    </Tooltip>
  ));
  const anchor = mounted.getByRole('button', {
    name: 'Shuffle',
  }).parentElement;
  const layer = screen
    .getByRole('tooltip', { hidden: true })
    .closest<HTMLElement>('[data-component="FloatingTooltip"]');
  if (!anchor || !layer) throw new Error('Tooltip host missing');
  anchor.getBoundingClientRect = () =>
    DOMRect.fromRect({ x: 68, y: 400, width: 44, height: 44 });
  layer.getBoundingClientRect = () =>
    DOMRect.fromRect({ width: 94, height: 30 });
  fireEvent.mouseEnter(anchor);
  expect(layer.style.getPropertyValue('translate')).toBe('43px 450px');
  expect([layer.style.left, layer.style.top]).toEqual(['', '']);
  mounted.unmount();
});
