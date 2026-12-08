import type { JSX } from '@solidjs/web';
import { createContext, createSignal } from 'solid-js';

export type DismissibleBannerPosition = 'top' | 'bottom';

export type DismissibleBannerPortalApi = {
  host: (position: DismissibleBannerPosition) => HTMLElement | null;
};

export const DismissibleBannerPortalContext =
  createContext<DismissibleBannerPortalApi | null>(null);

export type DismissibleBannerPortalProviderProps = {
  children: JSX.Element;
};

/**
 * In-flow top/bottom banners. Mount {@link DismissibleBannerPortalProvider}
 * once at the app root (inside the theme root); banners portal into its host
 * slots and push app content rather than covering it.
 *
 * Prefer hosting the portal on {@link AppFrame} so wide-mode hosts sit outside
 * the max-width column (full-bleed sheet) while banner content still aligns to
 * the frame column (`max-w-ui-space`). Use {@link InFlowBanner} for custom chrome (e.g. perf
 * HUD) and {@link DismissibleBanner} for the standard dismissible sheet. Mount
 * and dismiss are instant (no slide animation) for low-end Android.
 */
export function DismissibleBannerPortalProvider(
  props: DismissibleBannerPortalProviderProps
): JSX.Element {
  const [topHost, setTopHost] = createSignal<HTMLElement | null>(null);
  const [bottomHost, setBottomHost] = createSignal<HTMLElement | null>(null);
  const api: DismissibleBannerPortalApi = {
    host: (position) => (position === 'top' ? topHost() : bottomHost()),
  };
  return (
    <DismissibleBannerPortalContext value={api}>
      <div
        class="box flex-1 min-h-0 min-w-0"
        data-component="DismissibleBannerPortalRoot"
      >
        <div
          class="box shrink-0 w-full"
          data-component="DismissibleBannerPortalHost"
          data-position="top"
          ref={setTopHost}
        />
        <div class="box flex-1 min-h-0 min-w-0 relative">{props.children}</div>
        <div
          class="box shrink-0 w-full"
          data-component="DismissibleBannerPortalHost"
          data-position="bottom"
          ref={setBottomHost}
        />
      </div>
    </DismissibleBannerPortalContext>
  );
}
