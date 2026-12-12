import { expect, test } from 'bun:test';
import { Tooltip } from '@pkgs/ui-root-client-ts/tooltip';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';

test('pressing a tooltip trigger hides its label so the opened control is not covered', () => {
  const mounted = renderUi(() => (
    <Tooltip placement="bottom-end" label="Move or remove">
      <button type="button">More</button>
    </Tooltip>
  ));
  try {
    const anchor = mounted.getByRole('button', { name: 'More' }).parentElement;
    if (!anchor) throw new Error('Tooltip anchor missing');
    const label = screen.getByRole('tooltip', { hidden: true });
    fireEvent.mouseEnter(anchor);
    expect(label.getAttribute('aria-hidden')).toBeNull();
    fireEvent.pointerDown(anchor);
    expect(label.getAttribute('aria-hidden')).toBe('true');
  } finally {
    mounted.unmount();
  }
});
