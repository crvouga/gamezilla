import { useGlobalMenuIdentity } from '@libs/app-env-client-ts/global-menu-identity-context';
import { useSoundsPreference } from '@pkgs/sounds-client-ts/solid';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { AppHeaderGlobalMenuView } from './app-header-global-menu-view';
import { createConnectivity } from './use-connectivity';

/** Wires `AppHeaderGlobalMenuView` to identity, connectivity and preferences. */
export function AppHeaderGlobalMenu(): JSX.Element {
  const router = useRouter();
  const connectivity = createConnectivity();
  const menuIdentity = useGlobalMenuIdentity();
  const { muted, setMuted } = useSoundsPreference();
  return (
    <AppHeaderGlobalMenuView
      identity={menuIdentity()}
      connectivity={connectivity.status()}
      muted={muted()}
      onMutedChange={setMuted}
      onNavigate={(href) => router.push(href)}
    />
  );
}
