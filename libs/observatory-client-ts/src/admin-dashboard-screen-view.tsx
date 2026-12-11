import {
  DenialSurfaceView,
  type DenialView,
} from '@libs/permissions-client-ts/denial-surface-view';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import {
  AutomationArt,
  PuzzleArt,
  StatsArt,
} from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuScreen } from '@pkgs/ui-root-client-ts/menu-screen';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type AdminDashboardScreenViewProps = {
  /** Set when the person may not administer; replaces the dashboard. */
  readonly denial?: DenialView | undefined;
  readonly onObservatory: () => void;
  readonly onPopulation: () => void;
  readonly onPuzzles: () => void;
  readonly onSignOut: () => void;
};

function AdminDenial(props: { denial: DenialView }): JSX.Element {
  return (
    <ContentScreen
      screenId="admin-denied"
      breadcrumbs={[{ name: <Trans>Administration</Trans> }]}
    >
      <DenialSurfaceView denial={props.denial} />
    </ContentScreen>
  );
}

function AdminDashboardMenu(props: AdminDashboardScreenViewProps): JSX.Element {
  return (
    <MenuScreen
      screenId="admin-dashboard"
      breadcrumbs={[{ name: <Trans>Administration</Trans> }]}
      actions={[
        {
          type: 'secondary',
          label: <Trans>Sign out</Trans>,
          onClick: () => props.onSignOut(),
        },
      ]}
    >
      <MenuSection title={<Trans>People and activity</Trans>}>
        <MenuRow
          leading={<StatsArt />}
          title={<Trans>User Observatory</Trans>}
          caption={<Trans>See who is online and watch a live session.</Trans>}
          onClick={() => props.onObservatory()}
        />
        <MenuRow
          leading={<AutomationArt />}
          title={<Trans>Synthetic Population</Trans>}
          caption={
            <Trans>
              Inspect users and workers, review events, and manage the
              population.
            </Trans>
          }
          onClick={() => props.onPopulation()}
        />
      </MenuSection>
      <MenuSection title={<Trans>Game content</Trans>}>
        <MenuRow
          leading={<PuzzleArt />}
          title={<Trans>Puzzle catalogues</Trans>}
          caption={
            <Trans>
              Choose a game, save its puzzle file and load its puzzles.
            </Trans>
          }
          onClick={() => props.onPuzzles()}
        />
      </MenuSection>
    </MenuScreen>
  );
}

/**
 * Home screen for signed-in administrators. Each menu row opens a tool through
 * its callback, and the Sign out action opens the account confirmation. Its
 * denied state replaces it.
 */
export function AdminDashboardScreenView(
  props: AdminDashboardScreenViewProps
): JSX.Element {
  return (
    <Show when={props.denial} fallback={<AdminDashboardMenu {...props} />}>
      {(denial) => <AdminDenial denial={denial()} />}
    </Show>
  );
}
