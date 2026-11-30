import type { SubClient } from '@libs/sub-client-ts/client';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';
import type { JSX } from '@solidjs/web';
import type { GameRegistry } from './games-provider';
import { AppGamesProvider } from './games-provider';
import SessionProvider from './session-provider';
import {
  createSpaceAdmissionsInFlight,
  SpaceAdmissionsInFlightContext,
} from './space-admissions-in-flight';
import { SpaceMiniplayer } from './space-miniplayer';
import SpacesScreen from './spaces';

function spacesTabLabel(): string {
  const { t } = useLingui();
  return t`Spaces`;
}

const SpaceScreen = deferredComponent(() => import('./space'));

export function createSpacesClient(options: {
  readonly registry: GameRegistry;
}): SubClient {
  function SpacesChrome(props: {
    readonly children: JSX.Element;
  }): JSX.Element {
    const admissions = createSpaceAdmissionsInFlight();
    return (
      <SpaceAdmissionsInFlightContext value={admissions}>
        <AppGamesProvider registry={options.registry}>
          {props.children}
        </AppGamesProvider>
      </SpaceAdmissionsInFlightContext>
    );
  }
  return defineSubClient({
    name: 'spaces',
    routes: [
      { path: '/', tab: true, component: SpacesScreen },
      { path: '/space/:id', component: SpaceScreen },
    ],
    tabs: [
      {
        name: 'Spaces',
        href: '/',
        alsoActiveUnder: ['/space'],
        order: 0,
        label: spacesTabLabel,
        Icon: GamesArt,
        testID: Handles.tabSpaces,
      },
    ],
    chrome: SpacesChrome,
    session: SessionProvider,
    tabsDock: SpaceMiniplayer,
  });
}
