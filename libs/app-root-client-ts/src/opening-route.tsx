import { DeferredFallback } from '@pkgs/async-root-client-ts/deferred-component';
import { ScreenQueryOpening } from '@pkgs/sync-engine-client-ts/screen-query-opening';
import type { JSX } from '@solidjs/web';
import { type Component, createComponent } from 'solid-js';
import { useBrowserOpening } from './browser-opening';

const settledOpeningPaths = new Set([
  '/more',
  '/more/sound',
  '/more/server-status',
  '/more/sync',
  '/more/troubleshooting',
  '/profile',
  '/profile/privacy',
  '/profile/privacy/export/:accountId',
  '/space/:id',
]);

export function waitsForOpening(path: string): boolean {
  return settledOpeningPaths.has(path);
}

export function OpeningRoute(props: {
  readonly path: string;
  readonly screen: Component;
}): JSX.Element {
  const opening = useBrowserOpening();
  const render = () => createComponent(props.screen, {});
  if (!waitsForOpening(props.path) || !opening?.queryTimers()) return render();
  return (
    <ScreenQueryOpening value={opening.queryTimers}>
      <DeferredFallback value={null}>{render()}</DeferredFallback>
    </ScreenQueryOpening>
  );
}
