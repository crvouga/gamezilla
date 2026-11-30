/** @jsxImportSource @solidjs/web */
/**
 * Layout for the tab roots. Compact: the floating `AppTabBar` with any sub
 * docks (a minimized space's pill) floating above it. Wide: the app bar
 * (`AppFrame` header, `AppBarHost`) owns tab navigation, and a dock
 * publishes its pill into it rather than drawing a row.
 *
 * Docks are a named slot, not a list of imports: whichever subs were
 * composed in contribute theirs, and a shell running one sub shows one.
 */

import { usePathname, useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { RouteSectionProps } from '@solidjs/router';
import type { JSX } from '@solidjs/web';
import { For, Loading, Show } from 'solid-js';
import { useAppSubs } from './app-subs-context';
import { AppTabBar } from './app-tab-bar';

export function TabsLayout(props: RouteSectionProps): JSX.Element {
  const mode = useLayoutMode();
  const pathname = usePathname();
  const router = useRouter();
  const subs = useAppSubs();
  const docks = (): JSX.Element => (
    <Loading fallback={null}>
      <For each={subs.tabsDocks}>{(Dock) => <Dock />}</For>
    </Loading>
  );
  return (
    <StackVertical grow>
      <StackVertical grow>{props.children}</StackVertical>
      <Show when={mode() === 'compact'} fallback={docks()}>
        <AppTabBar
          pathname={pathname()}
          dock={docks()}
          onSelect={(tab) => {
            if (pathname() !== tab.href) router.push(tab.href);
          }}
        />
      </Show>
    </StackVertical>
  );
}
