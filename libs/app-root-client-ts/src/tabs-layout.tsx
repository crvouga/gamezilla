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
