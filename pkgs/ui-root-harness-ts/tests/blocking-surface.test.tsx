import { expect, test } from 'bun:test';
import { BlockingSurface } from '@pkgs/ui-root-client-ts/blocking-surface';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';

test('a blocking surface owns focus and exposes the recovery action', async () => {
  let recovered = false;
  const view = renderUi(() => (
    <SurfaceStackProvider>
      <Button title="Other action" />
      <BlockingSurface
        visible
        label="Opening checkout"
        onRequestClose={() => undefined}
      >
        <Button
          title="Try again"
          onClick={() => {
            recovered = true;
          }}
        />
      </BlockingSurface>
    </SurfaceStackProvider>
  ));
  try {
    const dialog = await screen.findByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(recovered).toBe(true);
  } finally {
    view.unmount();
  }
});

// regression: blocking-surface-scroll-unreachable
test('a blocking surface with nothing focusable inside can still be scrolled by keyboard', async () => {
  const view = renderUi(() => (
    <SurfaceStackProvider>
      <BlockingSurface
        visible
        label="Opening checkout"
        onRequestClose={() => undefined}
      >
        <p>Opening payment provider…</p>
      </BlockingSurface>
    </SurfaceStackProvider>
  ));
  try {
    const dialog = await screen.findByRole('dialog');
    const scroller = screen
      .getByText('Opening payment provider…')
      .closest<HTMLElement>('[data-component="ScrollView"]');
    expect(scroller && dialog.contains(scroller)).toBe(true);
    expect(scroller?.tabIndex).toBe(0);
  } finally {
    view.unmount();
  }
});

// regression: geometry-waiting-dialog-reported-as-trap
test('a blocking surface that waits on a handoff says it is busy', async () => {
  const view = renderUi(() => (
    <SurfaceStackProvider>
      <BlockingSurface
        visible
        busy
        label="Opening checkout"
        onRequestClose={() => undefined}
      >
        <p>Opening payment provider…</p>
      </BlockingSurface>
    </SurfaceStackProvider>
  ));
  try {
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull();
  } finally {
    view.unmount();
  }
});
