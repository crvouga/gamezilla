import { OverlayPortalProvider } from '@pkgs/ui-root-client-ts/overlay-portal';
import { PendingNavigationConfirmation } from '@pkgs/ui-root-client-ts/pending-navigation-provider';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import type { JSX } from '@solidjs/web';

export function AppUiPortals(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <OverlayPortalProvider>
      <SurfaceStackProvider>
        {props.children}
        <PendingNavigationConfirmation />
      </SurfaceStackProvider>
    </OverlayPortalProvider>
  );
}
