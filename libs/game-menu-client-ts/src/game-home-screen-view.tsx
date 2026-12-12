import type { ClassroomProgress } from '@libs/how-to-play-client-ts/classroom';
import type { GameLesson } from '@libs/how-to-play-client-ts/lesson';
import { GameHowToPlayView } from '@libs/how-to-play-client-ts/tour';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  type GameMenuChoice,
  GameMenuScreen,
} from '@pkgs/game-ui-client-ts/game-menu-screen';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type { GameStudyProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import {
  AutomationArt,
  FriendsArt,
  GamesArt,
  HistoryArt,
  MatchmakingArt,
  PuzzleArt,
  RulesArt,
  SettingsArt,
  StatsArt,
  ThemeArt,
} from '@pkgs/ui-root-client-ts/illustration';
import type { SpeakingAvatarSpeaker } from '@pkgs/ui-root-client-ts/speaking-avatar';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import type { GameMenuPlace } from './game-menu-places';
import { SHARED_GAME_SCREEN } from './shared-game-screens';

export const HOW_TO_PLAY_CHOICE = 'how-to-play';

export type GameMenuChoiceView = {
  readonly screen: string;
  readonly title: JSX.Element;
  readonly caption: JSX.Element;
};

const ICON: Readonly<Record<string, IconComponent>> = {
  [SHARED_GAME_SCREEN.puzzlesHome]: PuzzleArt,
  [SHARED_GAME_SCREEN.puzzleStats]: StatsArt,
  [SHARED_GAME_SCREEN.puzzlePacksHome]: PuzzleArt,
  [SHARED_GAME_SCREEN.puzzleBuildHome]: ThemeArt,
  [SHARED_GAME_SCREEN.puzzleHistoryHome]: HistoryArt,
  [SHARED_GAME_SCREEN.cooperative]: FriendsArt,
  [SHARED_GAME_SCREEN.vsHuman]: FriendsArt,
  [SHARED_GAME_SCREEN.vsBot]: AutomationArt,
  [SHARED_GAME_SCREEN.matchmakingHome]: MatchmakingArt,
  [SHARED_GAME_SCREEN.historyHome]: HistoryArt,
  [SHARED_GAME_SCREEN.settings]: SettingsArt,
  study: ThemeArt,
  [HOW_TO_PLAY_CHOICE]: RulesArt,
};

export type GameHomeScreenViewProps = {
  readonly Study?: ((props: GameStudyProps) => JSX.Element) | undefined;
  /** The game's name. */
  readonly title: string;
  readonly gameId: string;
  readonly speaker?: SpeakingAvatarSpeaker | undefined;
  /** The game's picture (its `GameTile` motif), before its name. */
  readonly tile: GameTileMotif;
  /** One line under the name: what the game is. */
  readonly subtitle: JSX.Element;
  /** Practice steps offered behind this device's How to play row. */
  readonly lesson?: GameLesson | undefined;
  /** Sound cues for the game's board transitions during lessons. */
  readonly cues?: GameCues | undefined;
  /** Optional account-synced lesson progress when shown locally. */
  readonly progress?: ClassroomProgress | undefined;
  /** The template screens the game offers, in the one order every game shares. */
  readonly choices: readonly GameMenuChoiceView[];
  readonly onChoose: (screen: string) => void;
  /** The small screen this device shows: the choices, or how to play. */
  readonly place: GameMenuPlace;
  readonly onOpen: (place: GameMenuPlace) => void;
};

function menuChoice(
  choice: GameMenuChoiceView,
  onClick: () => void
): GameMenuChoice {
  return {
    key: choice.screen,
    title: choice.title,
    caption: choice.caption,
    icon: ICON[choice.screen] ?? GamesArt,
    dataSet: { testid: Handles.gameChoice(choice.screen) },
    onClick,
  };
}

function GameMenuHub(props: GameHomeScreenViewProps): JSX.Element {
  const choices = createMemo((): GameMenuChoice[] => [
    ...props.choices.map((choice) =>
      menuChoice(choice, () => props.onChoose(choice.screen))
    ),
    ...(props.Study
      ? [
          menuChoice(
            {
              screen: 'study',
              title: <Trans>Practice and analysis</Trans>,
              caption: undefined,
            },
            () => props.onOpen({ screen: 'study' })
          ),
        ]
      : []),
    ...(props.lesson === undefined
      ? []
      : [
          menuChoice(
            {
              screen: HOW_TO_PLAY_CHOICE,
              title: <Trans>How to play</Trans>,
              caption: undefined,
            },
            () => props.onOpen({ screen: 'how-to-play' })
          ),
        ]),
  ]);
  return (
    <GameMenuScreen
      screenId="game-home"
      dataSet={{ testid: Handles.gameChoices }}
      title={props.title}
      motif={props.tile}
      subtitle={props.subtitle}
      choices={choices()}
    />
  );
}

/**
 * A game's menu in a space, presentational: a hub of the template screens
 * the game offers, with the same treatment for every destination.
 * How to play is a small place of its own behind the hub,
 * opened by its row.
 * `GameMenu` decides which choices the game offers, opens the screen each
 * one names and keeps this device's place.
 */
export function GameHomeScreenView(
  props: GameHomeScreenViewProps
): JSX.Element {
  const cuePort = useGameCuePort();
  const course = createMemo(() => {
    const lesson = props.lesson;
    return lesson && { lesson, gameId: props.gameId };
  });
  return (
    <Switch>
      <Match when={props.place.screen === 'study' && props.Study} keyed>
        {(Study) => <Study onExit={() => props.onOpen({ screen: 'home' })} />}
      </Match>
      <Match
        when={props.place.screen === 'home' || props.place.screen === 'study'}
      >
        <GameMenuHub {...props} />
      </Match>
      <Match when={props.place.screen !== 'home'}>
        <Show when={course()} keyed>
          {({ lesson, gameId }) => (
            <GameHowToPlayView
              title={props.title}
              lesson={lesson}
              gameId={gameId}
              speaker={props.speaker}
              cues={props.cues}
              onCue={cuePort.play}
              progress={props.progress}
              activeId={
                props.place.screen === 'lesson' ? props.place.id : undefined
              }
              onOpen={(id) => props.onOpen({ screen: 'lesson', id })}
              onSyllabus={() => props.onOpen({ screen: 'how-to-play' })}
            />
          )}
        </Show>
      </Match>
    </Switch>
  );
}
