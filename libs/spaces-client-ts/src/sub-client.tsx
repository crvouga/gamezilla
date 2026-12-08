import type { SubClient } from '@libs/sub-client-ts/client';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  deferredComponent,
  deferredModule,
} from '@pkgs/async-root-client-ts/deferred-component';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';
import type { JSX } from '@solidjs/web';
import {
  AppGamesProvider,
  type GameRegistrySource,
  isDeferredGameRegistry,
} from './games-provider';
import SessionProvider from './session-provider';
import {
  createSpaceAdmissionsInFlight,
  SpaceAdmissionsInFlightContext,
} from './space-admissions-in-flight';
import { SpaceMiniplayer } from './space-miniplayer';
import SpacesScreen from './spaces';

const SPACE_SCREEN = deferredModule(() => import('./space'));

function spacesTabLabel(): string {
  const { t } = useLingui();
  return t`Spaces`;
}

export function createSpacesClient(options: {
  readonly registry: GameRegistrySource;
}): SubClient {
  const registry = options.registry;
  const SpaceScreen = isDeferredGameRegistry(registry)
    ? deferredComponent(async () => {
        const [, loaded] = await Promise.all([
          registry.load(),
          SPACE_SCREEN.load(),
        ]);
        return loaded;
      })
    : deferredComponent(SPACE_SCREEN.load);
  function SpacesChrome(props: {
    readonly children: JSX.Element;
  }): JSX.Element {
    const admissions = createSpaceAdmissionsInFlight();
    return (
      <SpaceAdmissionsInFlightContext value={admissions}>
        <AppGamesProvider registry={registry}>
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
    ...(isDeferredGameRegistry(registry)
      ? { prefetch: () => registry.load().then(() => undefined) }
      : {}),
  });
}
