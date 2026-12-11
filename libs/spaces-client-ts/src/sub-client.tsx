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
import { preloadSpaceRoomComposer } from './games-bootstrap-from-plugins';
import {
  AppGamesProvider,
  type GameRegistrySource,
  isDeferredGameRegistry,
} from './games-provider';
import { prefetchHostingInviteModal } from './hosting-invite';
import { prefetchLeaveSpaceConfirmModal } from './leave-space-modal-provider';
import SessionProvider from './session-provider';
import {
  createSpaceAdmissionsInFlight,
  SpaceAdmissionsInFlightContext,
} from './space-admissions-in-flight';
import { SpaceMiniplayer } from './space-miniplayer';
import SpacesScreen from './spaces';
import { prefetchStopSpaceConfirmModal } from './stop-space-modal-provider';

const SPACE_SCREEN = deferredModule(() => import('./space'));

function spacesTabLabel(): string {
  const { t } = useLingui();
  return t`Spaces`;
}

function prefetchSpaceConfirmationModals(): Promise<void> {
  return Promise.all([
    prefetchStopSpaceConfirmModal(),
    prefetchLeaveSpaceConfirmModal(),
  ]).then(() => undefined);
}

function createSpaceScreen(registry: GameRegistrySource) {
  return deferredComponent(async () => {
    const tasks: readonly Promise<unknown>[] = isDeferredGameRegistry(registry)
      ? [
          registry.load(),
          prefetchSpaceConfirmationModals().catch(() => undefined),
        ]
      : [prefetchSpaceConfirmationModals().catch(() => undefined)];
    const [loaded] = await Promise.all([
      SPACE_SCREEN.load(),
      preloadSpaceRoomComposer(),
      ...tasks,
    ]);
    return loaded;
  });
}

export function createSpacesClient(options: {
  readonly registry: GameRegistrySource;
}): SubClient {
  const registry = options.registry;
  const SpaceScreen = createSpaceScreen(registry);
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
    prefetch: () =>
      Promise.all([
        SpaceScreen.preload(),
        prefetchSpaceConfirmationModals(),
        prefetchHostingInviteModal(),
        ...(isDeferredGameRegistry(registry) ? [registry.load()] : []),
      ]).then(() => undefined),
  });
}
