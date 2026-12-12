import { LINKED_MULTIPLAYER_PARAM } from '@libs/game-matchmaking-shared-ts/multiplayer-link';
import type { GamePuzzlesClient } from '@libs/game-puzzle-client-ts/puzzle-client';
import { PuzzleFrame } from '@libs/game-puzzle-client-ts/puzzle-frame';
import { GameSessionSeatsNote } from '@libs/game-session-client-ts/game-session-seats-note';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SpaceOffer } from '@libs/spaces-client-ts/space-offer-context';
import {
  SPACE_GAME_PARAM,
  spaceDetailHref,
} from '@libs/spaces-client-ts/space-routes';
import { useSpaceSessionUi } from '@libs/spaces-client-ts/space-session-ui-context';
import {
  DefineBackButton,
  GameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import type {
  GameScreen,
  VisitedGameScreen,
} from '@libs/spaces-client-ts/use-game-screen';
import {
  GameScreenProvider,
  useVisitedGameScreen,
} from '@libs/spaces-client-ts/use-game-screen';
import { useSpaceCan } from '@libs/spaces-client-ts/use-space-can';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import { GameMotifContext } from '@pkgs/game-ui-client-ts/game-motif';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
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
import { useMyLessonProgress } from './game-classroom-screen';
import type { GameClient } from './game-client';
import { GameHomeScreenView } from './game-home-screen-view';
import { gameChoices, type Offers, sharedScreens } from './game-menu-choices';
import { GAME_MENU_PLACES, type GameMenuPlace } from './game-menu-places';
import { SHARED_GAME_SCREEN } from './shared-game-screens';

function menuBackLabel(
  screen: string,
  gameTitle: string,
  games: string,
  syllabus: string
): string {
  if (screen === 'home') return games;
  if (screen === 'lesson') return syllabus;
  return gameTitle;
}

function openMenuPlace(
  place: GameMenuPlace,
  sharedClassroom: boolean,
  navigation: VisitedGameScreen,
  open: (place: GameMenuPlace) => void
): void {
  if (place.screen === 'how-to-play' && sharedClassroom) {
    navigation.showInRoom(SHARED_GAME_SCREEN.classroom);
    return;
  }
  open(place);
}

function useGameChoiceModel(props: {
  game: GameClient;
  offers: Offers;
  navigation: VisitedGameScreen;
}) {
  const { t } = useLingui();
  const session = useSpaceSessionUi();
  const engine = useSyncEngine();
  const leadsClassroom = useSpaceCan(
    () => session.spaceId,
    PERMISSION.spacesLeadClassroom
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
  return {
    progress,
    nav,
    choices,
    Subtitle: dynamic(() => props.game.subtitle),
    backLabel: () =>
      menuBackLabel(
        nav.place().screen,
        props.game.title,
        t`Games`,
        t`Syllabus`
      ),
    open: (place: GameMenuPlace) =>
      openMenuPlace(
        place,
        engine.status().online &&
          (leadsClassroom() || sharedScreen() === SHARED_GAME_SCREEN.classroom),
        props.navigation,
        nav.open
      ),
  };
}

function GameChoices(props: {
  game: GameClient;
  offers: Offers;
  navigation: VisitedGameScreen;
  onBackToGames: () => void;
}): JSX.Element {
  const model = useGameChoiceModel(props);
  const Subtitle = model.Subtitle;
  return (
    <>
      <DefineBackButton
        onPress={() => {
          if (!model.nav.back()) props.onBackToGames();
        }}
        label={model.backLabel()}
      />
      <GameHomeScreenView
        title={props.game.title}
        gameId={props.game.shared.id}
        tile={props.game.tile}
        subtitle={<Subtitle />}
        Study={props.game.presentation?.Study}
        lesson={props.game.lesson}
        cues={props.game.puzzleContent?.cues ?? props.game.presentation?.cues}
        progress={model.progress}
        choices={model.choices()}
        onChoose={(screen) => props.navigation.show(screen)}
        place={model.nav.place()}
        onOpen={model.open}
      />
    </>
  );
}

function useOpenLinkedMultiplayer(
  gameId: () => string,
  navigation: GameScreen,
  offered: () => boolean
): void {
  const params = useLocalSearchParams<{
    game?: string | undefined;
    multiplayer?: string | undefined;
  }>();
  const router = useRouter();
  const session = useSpaceSessionUi();
  const showsScreen = useSpaceCan(
    () => session.spaceId,
    PERMISSION.spacesShowScreen
  );
  let opened = false;
  createEffect(
    () => {
      const linkedGame = params()[SPACE_GAME_PARAM];
      return {
        linked:
          params()[LINKED_MULTIPLAYER_PARAM] !== undefined &&
          (linkedGame === undefined || linkedGame === gameId()) &&
          offered() &&
          showsScreen(),
        spaceId: session.spaceId,
        screen: navigation.screen(),
      };
    },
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
  useOpenLinkedMultiplayer(
    () => props.game.shared.id,
    navigation,
    () => offers('matchmaking')
  );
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
    <GameMotifContext value={() => props.game.tile}>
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
    </GameMotifContext>
  );
}

export function GameMenu(props: GameMenuProps): JSX.Element {
  return (
    <GameScreenProvider game={props.game.shared.id}>
      <GameMenuContent {...props} />
    </GameScreenProvider>
  );
}
