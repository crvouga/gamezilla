import { layer } from '@pkgs/ui-root-shared-ts/layers';
import { type JSX, Portal } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createSignal,
  Show,
  useContext,
} from 'solid-js';
import type { PortalHostFrame } from '../portal-host-frame';
import { createHostFrame, ZERO_PORTAL_HOST_FRAME } from '../portal-host-frame';

export type OverlayPortalApi = {
  readonly host: Accessor<HTMLElement | undefined>;
  readonly frame: Accessor<PortalHostFrame>;
  readonly containFixedPortals: boolean;
};

const OverlayPortalContext = createContext<OverlayPortalApi | null>(null);

export const OVERLAY_PORTAL_Z_INDEX = layer.overlay;

export type OverlayPortalProviderProps = {
  children: JSX.Element;
  containFixedPortals?: boolean | undefined;
};

/**
 * Overlay portal that renders content above the entire app (above
 * surface-stack modals, banners, etc.).
 *
 * Use it when a node needs to follow a pointer across stacking contexts (drag
 * previews, picker tooltips, top-of-app spinners). A single host layer is
 * mounted at the provider; `<OverlayPortal>` teleports its children into it.
 *
 * Mount **outside** `SurfaceStackProvider` so surface chrome (rendered in the
 * stack host) still resolves this context.
 */
export function OverlayPortalProvider(
  props: OverlayPortalProviderProps
): JSX.Element {
  const [root, setRoot] = createSignal<HTMLElement>();
  const [host, setHost] = createSignal<HTMLElement>();
  const api: OverlayPortalApi = {
    host,
    frame: createHostFrame(root),
    get containFixedPortals() {
      return props.containFixedPortals === true;
    },
  };
  return (
    <OverlayPortalContext value={api}>
      <div
        class="box flex-1 min-w-0 w-full max-w-full relative"
        data-component="OverlayPortalRoot"
        style={{ overflow: 'clip' }}
        ref={setRoot}
      >
        {props.children}
        <div
          class={['box absolute inset-0', { boxNone: true }]}
          data-component="OverlayPortalHost"
          style={{ 'z-index': OVERLAY_PORTAL_Z_INDEX }}
          ref={setHost}
        />
      </div>
    </OverlayPortalContext>
  );
}

export function useOverlayPortal(): OverlayPortalApi | null {
  return useContext(OverlayPortalContext);
}

export function useContainedPortalHost(): Accessor<HTMLElement | undefined> {
  const api = useContext(OverlayPortalContext);
  return () => (api?.containFixedPortals ? api.host() : undefined);
}

export function useOverlayPortalHostFrame(): Accessor<PortalHostFrame> {
  return (
    useContext(OverlayPortalContext)?.frame ?? (() => ZERO_PORTAL_HOST_FRAME)
  );
}

export type OverlayPortalProps = {
  /** Render nothing when `false`. Default `true`. */
  when?: boolean | undefined;
  children: JSX.Element;
};

/**
 * Teleports `children` into the overlay host. Renders inline (no portal) when
 * no provider is mounted so standalone usage still works.
 */
export function OverlayPortal(props: OverlayPortalProps): JSX.Element {
  const api = useOverlayPortal();
  return (
    <Show when={props.when ?? true}>
      <Show when={api?.host()} fallback={props.children}>
        {(host) => <Portal mount={host()}>{props.children}</Portal>}
      </Show>
    </Show>
  );
}

export type DismissibleBannerPosition = 'top' | 'bottom';

export type DismissibleBannerPortalApi = {
  host: (position: DismissibleBannerPosition) => HTMLElement | null;
};

export const DismissibleBannerPortalContext =
  createContext<DismissibleBannerPortalApi | null>(null);

const BANNER_LAYER = { 'z-index': 'var(--ui-layer-surface)' };

export type DismissibleBannerPortalProviderProps = {
  children: JSX.Element;
};

/**
 * Top/bottom banners. Mount {@link DismissibleBannerPortalProvider} once at
 * the app root (inside the theme root); banners portal into its host slots
 * and lie over the edge of the app, so one that arrives late never moves
 * what a person is reading.
 *
 * Prefer hosting the portal on {@link AppFrame} so wide-mode hosts sit outside
 * the max-width column (full-bleed sheet) while banner content still aligns to
 * the frame column (`max-w-ui-space`). Use {@link EdgeBanner} for custom chrome (e.g. perf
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
        class="box flex-1 min-h-0 min-w-0 relative"
        data-component="DismissibleBannerPortalRoot"
      >
        <div
          class="box absolute inset-x-0 top-0"
          style={BANNER_LAYER}
          data-component="DismissibleBannerPortalHost"
          data-position="top"
          ref={setTopHost}
        />
        <div class="box flex-1 min-h-0 min-w-0 relative">{props.children}</div>
        <div
          class="box absolute inset-x-0 bottom-0"
          style={BANNER_LAYER}
          data-component="DismissibleBannerPortalHost"
          data-position="bottom"
          ref={setBottomHost}
        />
      </div>
    </DismissibleBannerPortalContext>
  );
}
