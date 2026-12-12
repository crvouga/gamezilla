import { ConnectFourStoryBoard } from '@libs/game-session-client-ts/connect-four-story-board.example';
import { SpacePersonAvatar } from '@libs/spaces-client-ts/space-person-view';
import { AVERY, JORDAN } from '@libs/spaces-client-ts/spaces-story.example';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameClock } from '@pkgs/game-ui-client-ts/game-clock';
import { GameMotifContext } from '@pkgs/game-ui-client-ts/game-motif';
import {
  GAME_PLAYER_CHIP_AVATAR_SIZE,
  GamePlayerChip,
  GamePlayerRail,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import { GameActions, GameSection } from '@pkgs/game-ui-client-ts/game-section';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import {
  GameTurnPill,
  type GameTurnPillEmphasis,
  type GameTurnPillTone,
} from '@pkgs/game-ui-client-ts/game-turn-pill';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';
import { fn } from 'storybook/test';
import {
  MatchmakingScreenView,
  type MatchmakingScreenViewProps,
} from './matchmaking-screen-view';
import type {
  MultiplayerConfirm,
  MultiplayerGameCommands,
  MultiplayerGameView,
  MultiplayerMovesShown,
} from './multiplayer-game-view';
import type { MultiplayerResultShown } from './multiplayer-result-card';
import { useMultiplayerPlaces } from './use-multiplayer-places';

const resolved = () => fn(() => Promise.resolve());

export const SPEED_RATINGS = [
  { pool: 'bullet', rating: 1500, games: 0 },
  { pool: 'blitz', rating: 1623, games: 41 },
  { pool: 'rapid', rating: 1488, games: 12 },
  { pool: 'classical', rating: 1500, games: 0 },
  { pool: 'daily', rating: 1551, games: 3 },
] as const;

const DROPS = [3, 3, 4, 2, 4];

export function storyMoves(
  shownPly = DROPS.length,
  drops: readonly number[] = DROPS
): MultiplayerMovesShown {
  const moves = drops.map((column, index) => {
    const round = Math.floor(index / 2) + 1;
    const san = String(column + 1);
    const ordinal = `${String(round)}${index % 2 === 0 ? '.' : '...'}`;
    return {
      ply: index + 1,
      san,
      numbering: index % 2 === 0 ? ordinal : '',
      name: `${ordinal} ${san}`,
      swatch:
        index % 2 === 0
          ? ({ color: 'disc-one', mark: '●' } as const)
          : ({ color: 'disc-two', mark: '◆' } as const),
    };
  });
  return {
    moves,
    shownPly,
    reviewing:
      shownPly >= moves.length
        ? null
        : { after: moves[shownPly - 1]?.name ?? null },
    heading: 'Column',
  };
}

export const STORY_GAME: MultiplayerGameView = {
  timeControl: '5+0',
  players: 2,
  leave: 'resign',
  draw: 'offer',
  rematch: 'none',
  newOpponent: false,
  flip: null,
  moves: storyMoves(),
  record: null,
};

export const STORY_FINISHED_GAME: MultiplayerGameView = {
  ...STORY_GAME,
  leave: null,
  draw: 'none',
  rematch: 'offer',
  newOpponent: true,
  record: {
    record: '1. 4 4 2. 5 3 3. 5 1-0',
    finalPosition: 'connect-four:3,3,4,2,4',
  },
};

export function storyCommands(): MultiplayerGameCommands {
  return {
    offerDraw: resolved(),
    acceptDraw: resolved(),
    declineDraw: resolved(),
    offerRematch: resolved(),
    acceptRematch: resolved(),
    declineRematch: resolved(),
    newOpponent: resolved(),
    ask: fn(),
    flip: fn(),
    chooseMove: fn(),
    stepBack: fn(),
    stepForward: fn(),
    goToStart: fn(),
    returnToCurrent: fn(),
    copy: resolved(),
  };
}

export function StoryAvatar(props: {
  readonly who: 'alice' | 'bob';
  readonly size: AvatarSizeName;
}): JSX.Element {
  return (
    <SpacePersonAvatar
      person={props.who === 'alice' ? AVERY : JORDAN}
      size={props.size}
    />
  );
}

function StoryOpponentSeat(props: {
  readonly active?: boolean | undefined;
}): JSX.Element {
  return (
    <GamePlayerChip
      name="Bob (1487)"
      avatar={<StoryAvatar who="bob" size={GAME_PLAYER_CHIP_AVATAR_SIZE} />}
      swatch={{ color: 'disc-two', mark: '◆' }}
      swatchLabel="Yellow"
      active={props.active === true}
      trailing={
        <GameClock label="Yellow" value="4:12" active={props.active === true} />
      }
    />
  );
}

function StoryOwnSeat(props: {
  readonly ownName?: string | undefined;
  readonly watching?: boolean | undefined;
  readonly offline?: boolean | undefined;
  readonly lowClock?: boolean | undefined;
  readonly active: boolean;
}): JSX.Element {
  const live = () => props.active && props.offline !== true;
  return (
    <GamePlayerChip
      name={`${props.ownName ?? 'alice'} (1500)`}
      avatar={<StoryAvatar who="alice" size={GAME_PLAYER_CHIP_AVATAR_SIZE} />}
      swatch={{ color: 'disc-one', mark: '●' }}
      swatchLabel="Red"
      nameTag={
        <Show when={props.watching !== true}>
          <Badge
            intent="brand"
            size="sm"
            tone="solid"
            label={
              <>
                You<VisuallyHidden> play Red</VisuallyHidden>
              </>
            }
          />
        </Show>
      }
      tags={
        <Show when={props.offline === true}>
          <Badge intent="warning" label="Offline" />
        </Show>
      }
      active={live()}
      trailing={
        <GameClock
          label="Red"
          value={props.lowClock === true ? '0:09' : '3:47'}
          active={live()}
          low={props.lowClock === true}
        />
      }
    />
  );
}

export function StoryStage(props: {
  readonly moves?: readonly number[] | undefined;
  readonly onDrop?: ((column: number) => void) | undefined;
  readonly shown?: number | undefined;
  readonly active: boolean;
  readonly ownName?: string | undefined;
  readonly watching?: boolean | undefined;
  readonly offline?: boolean | undefined;
  readonly answering?: boolean | undefined;

  readonly theirTurn?: boolean | undefined;
  readonly lowClock?: boolean | undefined;
  readonly information: JSX.Element;
  readonly preparation?: JSX.Element;
  readonly feedback?: JSX.Element;
}): JSX.Element {
  const drops = () =>
    props.moves ?? DROPS.slice(0, props.shown ?? DROPS.length);
  return (
    <GameBoardStage
      seatCount={2}
      information={props.information}
      feedback={props.feedback}
      players={
        <GamePlayerRail aria-label="Players">
          <StoryOwnSeat {...props} active={props.active && !props.theirTurn} />
          <StoryOpponentSeat active={props.theirTurn} />
        </GamePlayerRail>
      }
    >
      {props.preparation}
      <ConnectFourStoryBoard
        onDrop={props.onDrop}
        moves={drops()}
        interactive={
          props.active &&
          props.theirTurn !== true &&
          props.watching !== true &&
          props.offline !== true
        }
        prompt={
          props.answering === true
            ? 'Drop a disc to decline and play on'
            : undefined
        }
      />
    </GameBoardStage>
  );
}

export function StoryAnnouncement(props: {
  readonly title: string;
  readonly detail?: string | undefined;
  readonly answer?: boolean | undefined;

  readonly emphasis?: GameTurnPillEmphasis | undefined;

  readonly tone?: GameTurnPillTone | undefined;
}): JSX.Element {
  const tone = () => props.tone ?? 'neutral';
  return (
    <GameTurnPill
      live
      look={props.answer === true || tone() !== 'neutral' ? 'pill' : 'plain'}
      emphasis={props.answer === true ? 'yours' : (props.emphasis ?? 'yours')}
      tone={tone()}
      title={props.title}
      detail={props.detail}
    />
  );
}

export const STORY_PARAMETERS = {
  appRouter: true,
  controls: {
    exclude: [
      'place',
      'denial',
      'commandDenial',
      'gamesLeft',
      'find',
      'search',
      'you',
      'ratings',
      'game',
      'commands',
      'board',
      'setup',
      'status',
      'goal',
      'result',
    ],
  },
};

export function storyArgs(): MatchmakingScreenViewProps {
  return {
    title: 'Connect Four',
    goal: 'Drop discs in turn. Four of yours in a row wins.',
    stage: 'idle',
    place: { screen: 'home' },
    onOpen: fn(),
    onBack: fn(),
    onLeave: fn(),
    error: null,
    online: true,
    find: { players: 2, timed: false, timeControl: '5+0' },
    onChooseTimeControl: fn(),
    onFind: resolved(),
    search: null,
    onStop: resolved(),
    ratings: [{ pool: 'game', rating: 1512, games: 34 }],
    game: null,
    commands: storyCommands(),
    confirming: null,
    manyPlayers: false,
    onConfirm: resolved(),
    onCloseConfirm: fn(),
  };
}

function StorySetup(props: {
  readonly status: string;
  readonly choosing?: boolean | undefined;
}): JSX.Element {
  return (
    <GameSection
      title="Private setups"
      description="Each side chooses a private setup before the first move."
    >
      <Show when={props.choosing === true}>
        <GameActions>
          <Button title="Random setup" variant="outline" intent="neutral" />
          <Button title="Choose this setup" disabled />
        </GameActions>
      </Show>
      <P variant="bodyBold" role="status">
        {props.status}
      </P>
      <StackHorizontal wrap align="center" gap="sm">
        <Badge intent="neutral" label="First side" />
        <Badge intent="neutral" label="Getting ready" />
        <Badge intent="neutral" label="Second side" />
        <Badge intent="success" label="Ready" />
      </StackHorizontal>
    </GameSection>
  );
}

export function StoryPlaces(props: MatchmakingScreenViewProps): JSX.Element {
  const nav = useMultiplayerPlaces(
    () => props.stage,
    () => props.commands.returnToCurrent()
  );
  const [chosen, setChosen] = createSignal<string | null>(null);
  const [asked, setAsked] = createSignal<MultiplayerConfirm | null>(null);
  createEffect(
    () => props.place,
    (place) => {
      nav.open(place);
    }
  );
  return (
    <MatchmakingScreenView
      {...props}
      place={nav.place()}
      commands={{
        ...props.commands,
        ask: (kind) => {
          props.commands.ask(kind);
          setAsked(kind);
        },
      }}
      confirming={asked() ?? props.confirming}
      onCloseConfirm={() => {
        props.onCloseConfirm();
        setAsked(null);
      }}
      find={{
        ...props.find,
        timeControl: chosen() ?? props.find.timeControl,
      }}
      onChooseTimeControl={(timeControl) => {
        props.onChooseTimeControl(timeControl);
        setChosen(timeControl);
      }}
      onOpen={(place) => {
        props.onOpen(place);
        nav.open(place);
      }}
      onBack={() => {
        props.onBack();
        nav.back();
      }}
    />
  );
}

export type StorySlots = {
  readonly motif?: GameTileMotif;
  readonly shown?: number;
  readonly ownName?: string;
  readonly watching?: boolean;
  readonly offline?: boolean;
  readonly announcement?: {
    readonly title: string;
    readonly detail?: string;
    readonly answer?: boolean;
    readonly emphasis?: GameTurnPillEmphasis;
    readonly tone?: GameTurnPillTone;
  };
  readonly lowClock?: boolean;
  readonly result?: MultiplayerResultShown;
  readonly setup?: { readonly status: string; readonly choosing?: boolean };
};

export function renderStory(slots: StorySlots = {}) {
  return (args: MatchmakingScreenViewProps): JSX.Element => (
    <GameMotifContext value={() => slots.motif ?? 'discs'}>
      <StoryPlaces
        {...args}
        you={{
          avatar: <Avatar kind="person" />,
          name: args.you?.name ?? 'River',
        }}
        board={(stage) => (
          <StoryStage
            shown={slots.shown}
            ownName={slots.ownName}
            watching={slots.watching}
            offline={slots.offline}
            answering={slots.announcement?.answer === true}
            theirTurn={slots.announcement?.emphasis === 'thinking'}
            lowClock={slots.lowClock}
            active={slots.announcement !== undefined}
            information={stage.information}
            preparation={stage.setup}
            feedback={stage.feedback}
          />
        )}
        status={
          slots.announcement === undefined ? undefined : (
            <StoryAnnouncement {...slots.announcement} />
          )
        }
        result={slots.result}
        setup={
          slots.setup === undefined ? undefined : (
            <StorySetup {...slots.setup} />
          )
        }
      />
    </GameMotifContext>
  );
}
