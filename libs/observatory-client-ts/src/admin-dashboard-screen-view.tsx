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
  /** Absent when the person may not open the observatory; hides its row. */
  readonly onObservatory?: (() => void) | undefined;
  /** Absent when the person may not view the population; hides its row. */
  readonly onPopulation?: (() => void) | undefined;
  /** Absent when the person may not manage puzzles; hides its row. */
  readonly onPuzzles?: (() => void) | undefined;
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

function PeopleSection(props: AdminDashboardScreenViewProps): JSX.Element {
  return (
    <MenuSection title={<Trans>People and activity</Trans>}>
      <Show when={props.onObservatory}>
        {(open) => (
          <MenuRow
            leading={<StatsArt />}
            title={<Trans>User Observatory</Trans>}
            caption={<Trans>See who is online and watch a live session.</Trans>}
            onClick={() => open()()}
          />
        )}
      </Show>
      <Show when={props.onPopulation}>
        {(open) => (
          <MenuRow
            leading={<AutomationArt />}
            title={<Trans>Synthetic Population</Trans>}
            caption={
              <Trans>
                Inspect users and workers, review events, and manage the
                population.
              </Trans>
            }
            onClick={() => open()()}
          />
        )}
      </Show>
    </MenuSection>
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
      <PeopleSection {...props} />
      <MenuSection title={<Trans>Game content</Trans>}>
        <Show when={props.onPuzzles}>
          {(open) => (
            <MenuRow
              leading={<PuzzleArt />}
              title={<Trans>Puzzle catalogues</Trans>}
              caption={
                <Trans>
                  Choose a game, save its puzzle file and load its puzzles.
                </Trans>
              }
              onClick={() => open()()}
            />
          )}
        </Show>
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
