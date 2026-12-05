import { LINKED_MULTIPLAYER_PARAM } from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import type { GamePuzzlesClient } from '@libs/game-puzzle-client-ts/puzzle-client';
import { PuzzleFrame } from '@libs/game-puzzle-client-ts/puzzle-frame';
import { GameSessionSeatsNote } from '@libs/game-session-client-ts/game-session-seats-note';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SpaceOffer } from '@libs/spaces-client-ts/space-offer-context';
import { spaceDetailHref } from '@libs/spaces-client-ts/space-routes';
import { useSpaceSessionUi } from '@libs/spaces-client-ts/space-session-ui-context';
import {
  DefineBackButton,
  GameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import type { GameScreen } from '@libs/spaces-client-ts/use-game-screen';
import {
  GameScreenProvider,
  useVisitedGameScreen,
} from '@libs/spaces-client-ts/use-game-screen';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createSpeak } from '@pkgs/tts-root-client-ts/solid';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import {
  useLocalSearchParams,
  useNavigationState,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { FadeSwitch } from '@pkgs/ui-root-client-ts/fade-switch';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { dynamic, type JSX } from '@solidjs/web';
import { createEffect, createMemo, Show } from 'solid-js';
import type { GameClient } from './game-client';
import { useMyLessonProgress } from './game-classroom-screen';
import { GameHomeScreenView } from './game-home-screen-view';
import { gameChoices, type Offers, sharedScreens } from './game-menu-choices';
import { GAME_MENU_PLACES } from './game-menu-places';
import { SHARED_GAME_SCREEN } from './shared-game-screens';

function GameChoices(props: {
  game: GameClient;
  offers: Offers;
  navigation: GameScreen;
  onBackToGames: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const session = useSpaceSessionUi();
  const isHost = useSpaceCan(
    () => session.spaceId,
    PERMISSION.spacesSelectGame
  );
  const sharedScreen = useSpaceRoomSelector(GamesRoomAttr.screen.from);
  const progress = useMyLessonProgress(() => props.game.shared.id);
  const nav = useScreenPlace(
    GAME_MENU_PLACES,
    () => 'open' as const,
    useNavigationState('game-menu-place')
  );
  const choices = createMemo(() =>
    gameChoices(props.game, props.offers).map((choice) => {
      const Title = choice.title;
      const Caption = choice.caption;
      return { screen: choice.screen, title: <Title />, caption: <Caption /> };
    })
  );
  const Subtitle = dynamic(() => props.game.subtitle);
  return (
    <>
      <DefineBackButton
        onPress={() => {
          if (!nav.back()) props.onBackToGames();
        }}
        label={
          nav.place().screen === 'home'
            ? t`Games`
            : nav.place().screen === 'lesson'
              ? t`Syllabus`
              : props.game.title
        }
      />
      <GameHomeScreenView
        title={props.game.title}
        gameId={props.game.shared.id}
        speaker={createSpeak}
        tile={props.game.tile}
        subtitle={<Subtitle />}
        lesson={props.game.lesson}
        progress={progress}
        choices={choices()}
        onChoose={(screen) => props.navigation.show(screen)}
        place={nav.place()}
        onOpen={(place) => {
          if (
            place.screen === 'how-to-play' &&
            (isHost() || sharedScreen() === SHARED_GAME_SCREEN.classroom)
          ) {
            props.navigation.show(SHARED_GAME_SCREEN.classroom);
            return;
          }
          nav.open(place);
        }}
      />
    </>
  );
}

function useOpenLinkedMultiplayer(
  navigation: GameScreen,
  offered: () => boolean
): void {
  const params = useLocalSearchParams<{ multiplayer?: string | undefined }>();
  const router = useRouter();
  const session = useSpaceSessionUi();
  const isHost = useSpaceCan(
    () => session.spaceId,
    PERMISSION.spacesSelectGame
  );
  let opened = false;
  createEffect(
    () => ({
      linked:
        params()[LINKED_MULTIPLAYER_PARAM] !== undefined &&
        offered() &&
        isHost(),
      spaceId: session.spaceId,
      screen: navigation.screen(),
    }),
    ({ linked, spaceId, screen }) => {
      if (!linked || opened) return;
      opened = true;
      if (screen !== SHARED_GAME_SCREEN.matchmakingHome)
        navigation.show(SHARED_GAME_SCREEN.matchmakingHome);
      router.replace(spaceDetailHref(spaceId));
    }
  );
}

function GameFrame(props: {
  game: GameClient;
  children: JSX.Element;
}): JSX.Element {
  return (
    <Show when={props.game.puzzles} keyed fallback={props.children}>
      {(puzzles: GamePuzzlesClient) => (
        <PuzzleFrame gameId={props.game.shared.id} puzzles={puzzles}>
          {props.children}
        </PuzzleFrame>
      )}
    </Show>
  );
}

type GameMenuProps = {
  game: GameClient;
  onBackToGames: () => void;
};

function GameMenuContent(props: GameMenuProps): JSX.Element {
  const navigation = useVisitedGameScreen();
  const offers: Offers = (capability) =>
    props.game.shared.registration?.capabilities[capability] !== undefined;
  useOpenLinkedMultiplayer(navigation, () => offers('matchmaking'));
  const screens = createMemo(
    () =>
      new Map(
        sharedScreens(props.game, offers, navigation).map((entry) => [
          entry.screen,
          entry.Screen,
        ])
      )
  );
  const choices = () => (
    <GameChoices
      game={props.game}
      offers={offers}
      navigation={navigation}
      onBackToGames={props.onBackToGames}
    />
  );
  const Shown = dynamic(() => screens().get(navigation.screen()) ?? choices);
  return (
    <GameFrame game={props.game}>
      <GameSessionSeatsNote />
      <StackVertical grow self="stretch">
        <SpaceOffer />
        <GameChoicesName name={props.game.title}>
          <FadeSwitch stateKey={navigation.screen()}>
            <Shown />
          </FadeSwitch>
        </GameChoicesName>
      </StackVertical>
    </GameFrame>
  );
}

export function GameMenu(props: GameMenuProps): JSX.Element {
  return (
    <GameScreenProvider game={props.game.shared.id}>
      <GameMenuContent {...props} />
    </GameScreenProvider>
  );
}
