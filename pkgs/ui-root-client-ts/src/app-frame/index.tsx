/** @jsxImportSource @solidjs/web */

import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  useAppFrameHeader,
  useAppFrameHeaderOverridden,
} from '../app-frame-chrome/index';
import { ContentEdgePaddingProvider } from '../content-edge-padding/index';
import { DismissibleBannerPortalProvider } from '../dismissible-top-banner/index';
import { ScreenFocusProvider } from '../screen-focus/index';
import { useLayoutMode } from '../use-layout-mode';

export type AppFrameProps = {
  /**
   * Wide-only bar (the `AppBar`): it floats at the top of the column. An
   * open space replaces it with its own `SpaceBar` (`useSetAppFrameHeader`).
   * Ignored on compact, where the `BottomTabBar` navigates.
   */
  header?: JSX.Element | undefined;
  children: JSX.Element;
};

function AppFrameWideColumn(props: AppFrameProps): JSX.Element {
  const header = useAppFrameHeader(() => props.header ?? null);
  // One column for every screen: tab screens, game stages and an open space
  // (its own bar included) all share one leading edge.
  const ownChrome = useAppFrameHeaderOverridden();
  return (
    <ContentEdgePaddingProvider step={0}>
      <div
        class="box flex-1 min-h-0 min-w-0 w-full mx-auto max-w-ui-wide px-4 pt-4 pb-4 gap-4"
        // A space's bar and the gap under it: what a board fitting the
        // window height leaves for that chrome.
        style={{
          '--ui-host-chrome-block-size': ownChrome()
            ? 'calc(var(--ui-bar-height) + var(--ui-space-sm))'
            : undefined,
        }}
        data-region="column"
      >
        <Show when={header()}>
          {(node) => (
            <div class="box shrink-0" data-region="header">
              {node()}
            </div>
          )}
        </Show>
        <div class="box flex-1 min-h-0 min-w-0" data-region="content">
          {props.children}
        </div>
      </div>
    </ContentEdgePaddingProvider>
  );
}

function AppFrameWide(props: AppFrameProps): JSX.Element {
  return (
    <main
      class="box flex-1 min-h-0 min-w-0 w-full max-w-full overflow-clip"
      data-component="AppFrame"
      data-mode="wide"
    >
      <DismissibleBannerPortalProvider>
        <AppFrameWideColumn {...props} />
      </DismissibleBannerPortalProvider>
    </main>
  );
}

function AppFrameCompact(props: AppFrameProps): JSX.Element {
  return (
    <main
      class="box flex-1 min-h-0"
      data-component="AppFrame"
      data-mode="compact"
    >
      <DismissibleBannerPortalProvider>
        <div class="box flex-1 min-h-0 min-w-0" data-region="content">
          {props.children}
        </div>
      </DismissibleBannerPortalProvider>
    </main>
  );
}

/**
 * `AppFrame` -- the root shell. Only one bar shows at a time:
 *
 * - **A: the app.** Wide: the paper `AppBar` floats at the top of the
 *   column, inset from the window's edges. Compact: each routed screen
 *   draws its own title bar and the paper `BottomTabBar` navigates.
 * - **B: a space is open.** Its `SpaceBar` replaces the app bar
 *   (`useSetAppFrameHeader(false)` plus the shell's own bar), so a game
 *   board keeps the window's full height.
 * - **C: a space is minimized.** The app bar returns with the space's
 *   `LiveSpacePill` in it (on a phone the pill docks above the tab bar).
 *
 * Regions (`data-region` on each box AppFrame draws):
 *
 * - **header** (wide only) -- the `header` prop, normally the `AppBar`.
 * - **column** (wide) -- the centered column (`max-w-ui-wide`), the same on
 *   every screen, so a space's bar, a game stage and a tab screen all start
 *   at one leading edge; narrower measures sit on that edge.
 * - **content** -- `children`, the routed screen. It owns its own scrolling
 *   and, on compact, its 16px page edge.
 *
 * Owns {@link DismissibleBannerPortalProvider} so top/bottom banner hosts sit
 * outside the column and span the full frame. Safe-area insets come from the
 * `.safeTop` / `.safeBottom` classes of the chrome inside.
 */
export function AppFrame(props: AppFrameProps): JSX.Element {
  const mode = useLayoutMode();
  return (
    <ScreenFocusProvider>
      <Show when={mode() === 'wide'} fallback={<AppFrameCompact {...props} />}>
        <AppFrameWide {...props} />
      </Show>
    </ScreenFocusProvider>
  );
}
