import { GameMotifContext } from '@pkgs/game-ui-client-ts/game-motif';
import {
  type OpenedPlace,
  placeBehind,
  placeIn,
} from '@pkgs/turn-game-client-ts/screen-places';
import type { JSX } from '@solidjs/web';
import { createSignal, omit, untrack } from 'solid-js';
import { ConnectFourStoryBoard } from './connect-four-story-board.example';
import { recordReviewing } from './game-frame-moves-view';
import { record, WON_LINE, WON_MOVES } from './game-frame-story.example';
import type { FramePhase, FrameTable } from './game-frame-view-types';
import {
  GAME_SESSION_PLACES,
  type GameSessionPlace,
} from './game-session-places';
import type { GameSessionScreenViewProps } from './game-session-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';

export type FrameStoryView = (props: GameSessionScreenViewProps) => JSX.Element;

export function FrameStory(
  props: GameSessionScreenViewProps & {
    readonly board?: JSX.Element;
    readonly setupBoard?: JSX.Element;
    readonly view?: FrameStoryView | undefined;
  }
): JSX.Element {
  const rest = omit(props, 'view');
  const View = untrack(() => props.view ?? PlayFriendScreenView);
  const [opened, setOpened] = createSignal<OpenedPlace<
    FramePhase,
    GameSessionPlace
  > | null>(untrack(() => ({ stage: props.phase, place: props.place })));
  const place = (): GameSessionPlace =>
    placeIn(GAME_SESSION_PLACES, props.phase, opened());
  return (
    <GameMotifContext value={() => 'discs'}>
      <View
        {...rest}
        place={place()}
        onOpen={(next) => {
          props.onOpen(next);
          setOpened({ stage: props.phase, place: next });
        }}
        onClose={() => {
          props.onClose();
          const behind = placeBehind(GAME_SESSION_PLACES, props.phase, place());
          setOpened(
            behind === null ? null : { stage: props.phase, place: behind }
          );
        }}
      />
    </GameMotifContext>
  );
}

function connectionAllowsDrop(args: GameSessionScreenViewProps): boolean {
  return args.connection === 'online' || args.connection === 'offline-local';
}

function viewerDecides(args: GameSessionScreenViewProps): boolean {
  const near = args.table.near;
  return (
    args.viewerSide !== null &&
    near?.side === args.viewerSide &&
    near.deciding &&
    !near.standIn
  );
}

function boardInteractive(args: GameSessionScreenViewProps): boolean {
  return (
    args.phase === 'active' &&
    !args.stopped &&
    connectionAllowsDrop(args) &&
    !args.status?.sending &&
    !recordReviewing(args.record) &&
    viewerDecides(args)
  );
}

function boardPrompt(args: GameSessionScreenViewProps): string | undefined {
  if (args.table.near?.choosing === true) return '';
  return args.play.canAnswerDraw
    ? 'Drop a disc to decline and play on'
    : undefined;
}

export function onBoard(moves: readonly number[], view?: FrameStoryView) {
  return (args: GameSessionScreenViewProps) => (
    <FrameStory
      {...args}
      view={view}
      board={
        <ConnectFourStoryBoard
          moves={moves}
          interactive={boardInteractive(args)}
          winning={moves === WON_MOVES ? WON_LINE : undefined}
          prompt={boardPrompt(args)}
        />
      }
    />
  );
}

function reviewedRecord(
  args: GameSessionScreenViewProps,
  drops: readonly number[],
  ply: number
): GameSessionScreenViewProps['record'] {
  if (args.record === null) return null;
  const played = record(drops.map((column) => String(column + 1)));
  return {
    ...args.record,
    moves: played.moves,
    movers: played.movers,
    displayedPly: ply,
  };
}

function reviewedStatus(
  args: GameSessionScreenViewProps,
  ownTurn: boolean
): GameSessionScreenViewProps['status'] {
  if (args.status === null) return null;
  return {
    ...args.status,
    description: ownTurn ? 'Red circle to move.' : 'Yellow diamond to move.',
    emphasis: ownTurn ? 'yours' : 'neutral',
  };
}

function reviewedTable(table: FrameTable, ownTurn: boolean): FrameTable {
  return {
    ...table,
    near: table.near === null ? null : { ...table.near, deciding: ownTurn },
    others: table.others.map((seat) => ({ ...seat, deciding: !ownTurn })),
  };
}

export function onReview(all: readonly number[]) {
  return (args: GameSessionScreenViewProps) => {
    const [drops, setDrops] = createSignal<readonly number[]>(all);
    const [ply, setPly] = createSignal(args.record?.displayedPly ?? all.length);
    const live = (): boolean => ply() === drops().length;
    const ownTurn = (): boolean => drops().length % 2 === 0;
    return (
      <FrameStory
        {...args}
        record={reviewedRecord(args, drops(), ply())}
        status={reviewedStatus(args, ownTurn())}
        table={reviewedTable(args.table, ownTurn())}
        onSeek={(next) => {
          args.onSeek(next);
          if (next >= 0 && next <= drops().length) setPly(next);
        }}
        onClose={() => {
          args.onClose();
          setPly(drops().length);
        }}
        board={
          <ConnectFourStoryBoard
            moves={drops().slice(0, ply())}
            interactive={args.phase === 'active' && live() && ownTurn()}
            onDrop={(column) => {
              const played = [...drops(), column];
              setDrops(played);
              setPly(played.length);
            }}
          />
        }
      />
    );
  };
}
