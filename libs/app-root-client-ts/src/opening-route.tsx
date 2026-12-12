import { DeferredFallback } from '@pkgs/async-root-client-ts/deferred-component';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { ScreenQueryOpening } from '@pkgs/sync-engine-client-ts/screen-query-opening';
import type { JSX } from '@solidjs/web';
import { type Component, createComponent, createSignal, Show } from 'solid-js';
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

function renderAfterNextTask(
  timers: Timers,
  render: () => JSX.Element
): JSX.Element {
  const [due, setDue] = createSignal(false);
  timers.setTimeout(() => setDue(true), 0);
  return <Show when={due()}>{render()}</Show>;
}

export function OpeningRoute(props: {
  readonly path: string;
  readonly screen: Component;
}): JSX.Element {
  const opening = useBrowserOpening();
  const timers = opening?.queryTimers() ?? null;
  const render = () => createComponent(props.screen, {});
  if (opening === null || timers === null) return render();
  if (!waitsForOpening(props.path)) return renderAfterNextTask(timers, render);
  return (
    <ScreenQueryOpening value={opening.queryTimers}>
      <DeferredFallback value={null}>{render()}</DeferredFallback>
    </ScreenQueryOpening>
  );
}
