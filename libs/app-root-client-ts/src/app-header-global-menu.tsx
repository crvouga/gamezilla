import { useGlobalMenuIdentity } from '@libs/app-env-client-ts/global-menu-identity-context';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { AppHeaderGlobalMenuView } from './app-header-global-menu-view';
import { createConnectivity } from './use-connectivity';

/** Wires `AppHeaderGlobalMenuView` to identity, connectivity and navigation. */
export function AppHeaderGlobalMenu(): JSX.Element {
  const router = useRouter();
  const connectivity = createConnectivity();
  const menuIdentity = useGlobalMenuIdentity();
  return (
    <AppHeaderGlobalMenuView
      identity={menuIdentity()}
      connectivity={connectivity.status()}
      onNavigate={(href) => router.push(href)}
    />
  );
}
