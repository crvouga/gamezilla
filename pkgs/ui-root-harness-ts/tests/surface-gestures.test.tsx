import { expect, mock, test } from 'bun:test';
import { GameResultOverlay } from '@pkgs/game-ui-client-ts/game-stage-overlay';
import { AppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { CommandPalette } from '@pkgs/ui-root-client-ts/command-palette';
import { CommandPaletteTrigger } from '@pkgs/ui-root-client-ts/command-palette-trigger';
import { CommandRegistryProvider } from '@pkgs/ui-root-client-ts/command-registry-context';
import {
  DismissibleBanner,
  DismissibleBannerPortalProvider,
} from '@pkgs/ui-root-client-ts/dismissible-top-banner';
import { ModalBackdrop } from '@pkgs/ui-root-client-ts/modal-backdrop';
import { ModalContent } from '@pkgs/ui-root-client-ts/modal-content';
import { ModalHeader } from '@pkgs/ui-root-client-ts/modal-parts';
import { ModalRoot } from '@pkgs/ui-root-client-ts/modal-root';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { ScreenBase } from '@pkgs/ui-root-client-ts/screen-base';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { createRouter, memoryHistory } from '@solidjs/router';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { cssOf, mustQuery, renderUi } from './render';

type Point = { readonly x: number; readonly y: number };

function swipeElement(
  target: Element,
  from: Point,
  to: Point,
  options?: {
    readonly steps?: number;
    readonly cancel?: boolean;
    readonly pointerId?: number;
    readonly pointerType?: string;
  }
): void {
  const steps = options?.steps ?? 4;
  const pointerId = options?.pointerId ?? 1;
  const pointerType = options?.pointerType ?? 'touch';
  fireEvent.pointerDown(target, {
    clientX: from.x,
    clientY: from.y,
    pointerId,
    pointerType,
    button: 0,
    isPrimary: true,
  });
  for (let step = 1; step <= steps; step += 1) {
    const ratio = step / steps;
    fireEvent.pointerMove(target, {
      clientX: from.x + (to.x - from.x) * ratio,
      clientY: from.y + (to.y - from.y) * ratio,
      pointerId,
      pointerType,
      isPrimary: true,
    });
  }
  if (options?.cancel === true) {
    fireEvent.pointerCancel(target, {
      clientX: to.x,
      clientY: to.y,
      pointerId,
      pointerType,
      isPrimary: true,
    });
    return;
  }
  fireEvent.pointerUp(target, {
    clientX: to.x,
    clientY: to.y,
    pointerId,
    pointerType,
    isPrimary: true,
  });
}

test('bottom sheet renders a grab handle and closes when swiped down past threshold', () => {
  const onClose = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface visible onClose={onClose} title="Game menu">
          <p>{'Sheet body'}</p>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  expect(mustQuery('[data-component="SheetGrabHandle"]')).toBeInTheDocument();
  const sheet = mustQuery('[data-component="ModalContent"]');
  const scrim = mustQuery('[data-component="ModalScrim"]');

  fireEvent.pointerDown(sheet, {
    clientX: 200,
    clientY: 400,
    pointerId: 1,
    pointerType: 'touch',
    button: 0,
    isPrimary: true,
  });
  fireEvent.pointerMove(sheet, {
    clientX: 200,
    clientY: 460,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
  });
  expect(sheet).toHaveAttribute('data-swiping');
  expect(cssOf(sheet)).toContain('translate3d(0px,');
  const scrimOpacity = scrim instanceof HTMLElement ? scrim.style.opacity : '';
  expect(Number(scrimOpacity)).toBeLessThan(1);

  fireEvent.pointerMove(sheet, {
    clientX: 200,
    clientY: 560,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
  });
  fireEvent.pointerUp(sheet, {
    clientX: 200,
    clientY: 560,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('short swipe snaps back without closing, and pointercancel never closes', () => {
  const onClose = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface visible onClose={onClose} title="Game menu">
          <p>{'Sheet body'}</p>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  const sheet = mustQuery('[data-component="ModalContent"]');
  swipeElement(sheet, { x: 200, y: 400 }, { x: 200, y: 424 });
  expect(onClose).not.toHaveBeenCalled();
  expect(sheet).not.toHaveAttribute('data-swiping');

  swipeElement(sheet, { x: 200, y: 400 }, { x: 200, y: 620 }, { cancel: true });
  expect(onClose).not.toHaveBeenCalled();
});

test('does not hijack downward swipe while an inner scroll container is scrolled down', () => {
  const onClose = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface visible onClose={onClose} title="Long sheet">
          <div style={{ height: '1200px' }}>{'Tall content'}</div>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 600 }
  );

  const scroller = mustQuery('[data-component="ScrollView"]');
  Object.defineProperty(scroller, 'scrollHeight', {
    configurable: true,
    value: 1200,
  });
  Object.defineProperty(scroller, 'clientHeight', {
    configurable: true,
    value: 300,
  });
  Object.defineProperty(scroller, 'scrollTop', {
    configurable: true,
    writable: true,
    value: 120,
  });

  const content = mustQuery('[data-component="ScrollViewContent"]');
  swipeElement(content, { x: 200, y: 300 }, { x: 200, y: 500 });
  expect(onClose).not.toHaveBeenCalled();

  scroller.scrollTop = 0;
  swipeElement(content, { x: 200, y: 300 }, { x: 200, y: 500 });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('closable=false hides the grab handle and ignores swipe-to-dismiss', () => {
  const onClose = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface
          visible
          closable={false}
          onClose={onClose}
          title="Locked"
        >
          <p>{'Must complete'}</p>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  expect(
    document.querySelector('[data-component="SheetGrabHandle"]') === null
  ).toBe(true);
  const sheet = mustQuery('[data-component="ModalContent"]');
  swipeElement(sheet, { x: 200, y: 400 }, { x: 200, y: 640 });
  expect(onClose).not.toHaveBeenCalled();
});

test('swiping down from a button inside the sheet closes without triggering the button click, while tapping still clicks', () => {
  const onClose = mock();
  const onAction = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface visible onClose={onClose} title="Game menu">
          <button type="button" data-testid="row-action" onClick={onAction}>
            {'Resign'}
          </button>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  const button = screen.getByTestId('row-action');
  fireEvent.pointerDown(button, {
    clientX: 200,
    clientY: 400,
    pointerId: 1,
    pointerType: 'touch',
    button: 0,
    isPrimary: true,
  });
  fireEvent.pointerUp(button, {
    clientX: 200,
    clientY: 402,
    pointerId: 1,
    pointerType: 'touch',
    isPrimary: true,
  });
  fireEvent.click(button);
  expect(onAction).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();

  swipeElement(button, { x: 200, y: 400 }, { x: 200, y: 580 });
  fireEvent.click(button);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onAction).toHaveBeenCalledTimes(1);
});

test('swiping down starting on ModalScrim closes once without double-firing on click', () => {
  const onClose = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface visible onClose={onClose} title="Game menu">
          <p>{'Sheet body'}</p>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  const scrim = mustQuery('[data-component="ModalScrim"]');
  swipeElement(scrim, { x: 200, y: 100 }, { x: 200, y: 260 });
  fireEvent.click(scrim);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('wide side drawer closes on swipe right and ignores swipe down', () => {
  const onClose = mock();
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ResponsiveSurface visible onClose={onClose} title="Filters">
          <p>{'Drawer body'}</p>
        </ResponsiveSurface>
      </SurfaceStackProvider>
    ),
    { width: 1200, height: 800 }
  );

  expect(
    document.querySelector('[data-component="SheetGrabHandle"]') === null
  ).toBe(true);
  const drawer = mustQuery('[data-component="ModalContent"]');
  swipeElement(drawer, { x: 960, y: 300 }, { x: 960, y: 520 });
  expect(onClose).not.toHaveBeenCalled();

  swipeElement(drawer, { x: 900, y: 300 }, { x: 1120, y: 300 });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('centered modal and direct ModalBackdrop close on swipe down unless backdrop dismiss is disabled', () => {
  const onClose = mock();
  const [dismissOnBackdrop, setDismissOnBackdrop] = createSignal(false);
  renderUi(
    () => (
      <SurfaceStackProvider>
        <ModalRoot visible onRequestClose={onClose}>
          <ModalBackdrop
            onClick={onClose}
            dismissOnBackdrop={dismissOnBackdrop()}
          >
            <ModalContent>
              <ModalHeader title="Dialog" />
            </ModalContent>
          </ModalBackdrop>
        </ModalRoot>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  const modal = mustQuery('[data-component="ModalContent"]');
  swipeElement(modal, { x: 200, y: 300 }, { x: 200, y: 520 });
  expect(onClose).not.toHaveBeenCalled();

  setDismissOnBackdrop(true);
  flush();
  swipeElement(modal, { x: 200, y: 300 }, { x: 200, y: 520 });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('CommandPalette closes when swiped up', () => {
  renderUi(
    () => (
      <SurfaceStackProvider>
        <CommandRegistryProvider>
          <CommandPaletteTrigger />
          <CommandPalette />
        </CommandRegistryProvider>
      </SurfaceStackProvider>
    ),
    { width: 400, height: 800 }
  );

  fireEvent.click(screen.getByRole('button', { name: 'Open command palette' }));
  const palette = mustQuery('[data-component="ModalContent"]');
  swipeElement(palette, { x: 200, y: 200 }, { x: 200, y: 60 });
  expect(
    document.querySelector('[data-component="CommandPalette"]') === null
  ).toBe(true);
});

test('ToastStack dismisses on swipe down or sideways unless persistent, and calls Notice onDismiss when claimed', () => {
  const onNoticeDismiss = mock();
  renderUi(
    () => (
      <>
        <ToastStack dataSet={{ testid: 'stack-default' }}>
          <Notice tone="info">{'Offline'}</Notice>
        </ToastStack>
        <ToastStack dataSet={{ testid: 'stack-owned' }}>
          <Notice tone="warning" onDismiss={onNoticeDismiss}>
            {'Action failed'}
          </Notice>
        </ToastStack>
        <ToastStack persistent dataSet={{ testid: 'stack-persistent' }}>
          <Notice tone="info">{'Reconnecting'}</Notice>
        </ToastStack>
      </>
    ),
    { width: 400, height: 800 }
  );

  const defaultCard = mustQuery(
    '[data-testid="stack-default"] [data-component="Notice"]'
  );
  swipeElement(defaultCard, { x: 200, y: 700 }, { x: 340, y: 700 });
  expect(screen.queryByTestId('stack-default') === null).toBe(true);

  const ownedCard = mustQuery(
    '[data-testid="stack-owned"] [data-component="Notice"]'
  );
  swipeElement(ownedCard, { x: 200, y: 700 }, { x: 200, y: 820 });
  expect(onNoticeDismiss).toHaveBeenCalledTimes(1);

  const persistentCard = mustQuery(
    '[data-testid="stack-persistent"] [data-component="Notice"]'
  );
  swipeElement(persistentCard, { x: 200, y: 700 }, { x: 360, y: 700 });
  expect(screen.getByTestId('stack-persistent')).toBeInTheDocument();
});

test('DismissibleBanner dismisses on swipe up for top banners and swipe down for bottom banners', () => {
  const dismissTop = mock();
  const dismissBottom = mock();
  renderUi(
    () => (
      <DismissibleBannerPortalProvider>
        <DismissibleBanner
          visible
          position="top"
          title="Update ready"
          onDismiss={dismissTop}
          dataSet={{ testid: 'top-banner' }}
        />
        <DismissibleBanner
          visible
          position="bottom"
          title="Saved offline"
          onDismiss={dismissBottom}
          dataSet={{ testid: 'bottom-banner' }}
        />
        <p>{'Content'}</p>
      </DismissibleBannerPortalProvider>
    ),
    { width: 400, height: 800 }
  );

  swipeElement(
    screen.getByTestId('top-banner'),
    { x: 200, y: 80 },
    { x: 200, y: 0 }
  );
  expect(dismissTop).toHaveBeenCalledTimes(1);

  swipeElement(
    screen.getByTestId('bottom-banner'),
    { x: 200, y: 740 },
    { x: 200, y: 840 }
  );
  expect(dismissBottom).toHaveBeenCalledTimes(1);
});

test('GameResultOverlay dismisses on swipe down when backdrop dismiss is enabled', () => {
  const onDismiss = mock();
  renderUi(
    () => (
      <GameResultOverlay
        tone="won"
        title="You won"
        dismissLabel="Show the board"
        onDismiss={onDismiss}
      />
    ),
    { width: 400, height: 800 }
  );

  const overlay = mustQuery('[data-component="GameResultOverlay"]');
  swipeElement(overlay, { x: 200, y: 300 }, { x: 200, y: 500 });
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

test('compact ScreenBase navigates back on left-edge swipe right, not mid-screen swipe', () => {
  const onBack = mock();
  const history = memoryHistory();
  history.set({ value: '/more/account' });
  const Router = createRouter({
    history,
    routes: [
      {
        path: '*all',
        component: (): JSX.Element => (
          <ScreenBase
            screenId="account"
            breadcrumbs={[
              { name: 'More', onClick: onBack },
              { name: 'Account' },
            ]}
            content={() => <p>{'Account body'}</p>}
          />
        ),
      },
    ],
  });
  renderUi(
    () => (
      <Router>
        {(route) => <AppRouterProvider>{route.children}</AppRouterProvider>}
      </Router>
    ),
    { width: 400, height: 800 }
  );

  const screenRoot = mustQuery('[data-component="ScreenBase"]');
  swipeElement(screenRoot, { x: 160, y: 300 }, { x: 340, y: 300 });
  expect(onBack).not.toHaveBeenCalled();

  swipeElement(screenRoot, { x: 12, y: 300 }, { x: 180, y: 300 });
  expect(onBack).toHaveBeenCalledTimes(1);
});
