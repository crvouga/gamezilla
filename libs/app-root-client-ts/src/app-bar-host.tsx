/** @jsxImportSource @solidjs/web */
/**
 * The app bar wired to the router and the composed subs' tabs, and the
 * bell a space's bar shows in its place.
 */

import { usePathname, useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { AppBarView } from './app-bar-view';
import { useAppTabs } from './app-tabs';

/** `AppBarView` over the router, the tabs and the frame's account menu. */
export function AppBarHost(): JSX.Element {
  const router = useRouter();
  const pathname = usePathname();
  const tabs = useAppTabs();
  return (
    <AppBarView
      tabs={tabs()}
      pathname={pathname()}
      onSelect={(tab) => router.push(tab.href)}
    />
  );
}

/**
 * The destinations a sub keeps in sight inside a space (the notifications
 * bell and its unread badge), as labeled keys on wide layouts and icon
 * buttons on compact layouts, matching the `SpaceBar` tools.
 */
export function SpaceBarDestinations(): JSX.Element {
  const mode = useLayoutMode();
  const router = useRouter();
  const tabs = useAppTabs();
  const shown = createMemo(() => tabs().filter((tab) => tab.showInSpaceBar));
  return (
    <For each={shown()}>
      {(tab) => (
        <Show
          when={mode() === 'wide'}
          fallback={
            <IconButton
              label={tab.label}
              size={44}
              tooltip="default"
              onClick={() => router.push(tab.href)}
              dataSet={{ testid: `${tab.testID}-space-bar` }}
            >
              <tab.Icon size={24} color="icon" />
            </IconButton>
          }
        >
          <Button
            title={tab.label}
            size="sm"
            icon={tab.Icon}
            intent="neutral"
            variant="solid"
            onClick={() => router.push(tab.href)}
            dataSet={{ testid: `${tab.testID}-space-bar` }}
          />
        </Show>
      )}
    </For>
  );
}
