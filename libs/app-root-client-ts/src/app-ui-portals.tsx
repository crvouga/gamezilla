import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { OverlayPortalProvider } from '@pkgs/ui-root-client-ts/overlay-portal';
import { usePendingNavigation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import type { JSX } from '@solidjs/web';
import { createEffect, Show } from 'solid-js';
import { useAppHost } from './embedded-app-context';

const DeferredPendingNavigationConfirmation = deferredComponent(
  () => import('@pkgs/ui-root-client-ts/pending-navigation-provider'),
  'PendingNavigationConfirmation',
  { fallback: () => null }
);

function PendingNavigationConfirmationGate(): JSX.Element {
  const navigation = usePendingNavigation();
  createEffect(
    () => navigation?.blocked() === true,
    (blocked) => {
      if (blocked) void DeferredPendingNavigationConfirmation.preload();
    }
  );
  return (
    <Show when={navigation?.confirming()}>
      <DeferredPendingNavigationConfirmation />
    </Show>
  );
}

export function AppUiPortals(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const host = useAppHost();
  return (
    <OverlayPortalProvider containFixedPortals={host.containFixedPortals}>
      <SurfaceStackProvider>
        <ToastProvider>{props.children}</ToastProvider>
        <PendingNavigationConfirmationGate />
      </SurfaceStackProvider>
    </OverlayPortalProvider>
  );
}
