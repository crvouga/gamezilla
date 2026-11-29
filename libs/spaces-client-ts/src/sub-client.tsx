import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';
import SessionProvider from './session-provider';
import { SpaceMiniplayer } from './space-miniplayer';
import SpacesScreen from './spaces';
/** @jsxImportSource @solidjs/web */
/**
 * What spaces contributes to a client app: the lobby and space screens, the
 * Spaces tab, the miniplayer dock, and the providers a space needs — the game
 * module registry above the sync gate, and the open-room / modal context
 * inside it.
 */

import type { SubClient } from '@libs/sub-client-ts/client';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';

import type { JSX } from '@solidjs/web';
import type { GameRegistry } from './games-provider';
import { AppGamesProvider } from './games-provider';
import {
  createSpaceAdmissionsInFlight,
  SpaceAdmissionsInFlightContext,
} from './space-admissions-in-flight';

/** Read inside the tab memo, so the label follows the active locale. */
function spacesTabLabel(): string {
  const { t } = useLingui();
  return t`Spaces`;
}

/**
 * The composition root injects the game-plugin registry: games depend
 * on spaces, so spaces cannot import them.
 */
/** The space itself; the lobby is the opening. */
const SpaceScreen = deferredComponent(() => import('./space'));

export function createSpacesClient(options: {
  readonly registry: GameRegistry;
}): SubClient {
  function SpacesChrome(props: {
    readonly children: JSX.Element;
  }): JSX.Element {
    // Once per client, above the session remounts: a space created just
    // before a remount is still waited on by the room that opens after it.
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
        // Everything inside a space belongs to Spaces.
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
