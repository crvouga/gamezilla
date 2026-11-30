import {
  type OpenedPlace,
  placeBehind,
  placeIn,
} from '@pkgs/turn-game-client-ts/screen-places';
import type { JSX } from '@solidjs/web';
import { createSignal, untrack } from 'solid-js';
import { ConnectFourStoryBoard } from './connect-four-story-board.example';
import { recordReviewing } from './game-frame-moves-view';
import { record, WON_LINE, WON_MOVES } from './game-frame-story.example';
import type { FramePhase } from './game-frame-view-types';
import {
  GAME_SESSION_PLACES,
  type GameSessionPlace,
} from './game-session-places';
import type { GameSessionScreenViewProps } from './game-session-screen-view';
import { PlayFriendScreenView } from './play-friend-screen-view';

export function FrameStory(
  props: GameSessionScreenViewProps & {
    readonly board?: JSX.Element;
    readonly setupBoard?: JSX.Element;
  }
): JSX.Element {
  const [opened, setOpened] = createSignal<OpenedPlace<
    FramePhase,
    GameSessionPlace
  > | null>(untrack(() => ({ stage: props.phase, place: props.place })));
  const place = (): GameSessionPlace =>
    placeIn(GAME_SESSION_PLACES, props.phase, opened());
  return (
    <PlayFriendScreenView
      {...props}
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
  );
}

export function onBoard(moves: readonly number[]) {
  return (args: GameSessionScreenViewProps) => (
    <FrameStory
      {...args}
      board={
        <ConnectFourStoryBoard
          moves={moves}
          interactive={
            args.phase === 'active' &&
            !args.stopped &&
            (args.connection === 'online' ||
              args.connection === 'offline-local') &&
            !args.status?.sending &&
            !recordReviewing(args.record) &&
            args.viewerSide !== null &&
            args.table.near?.side === args.viewerSide &&
            args.table.near.deciding &&
            !args.table.near.standIn
          }
          winning={moves === WON_MOVES ? WON_LINE : undefined}
          prompt={
            args.table.near?.choosing === true
              ? ''
              : args.play.canAnswerDraw
                ? 'Drop a disc to decline and play on'
                : undefined
          }
        />
      }
    />
  );
}

export function onReview(all: readonly number[]) {
  return (args: GameSessionScreenViewProps) => {
    const [drops, setDrops] = createSignal<readonly number[]>(all);
    const [ply, setPly] = createSignal(args.record?.displayedPly ?? all.length);
    const live = (): boolean => ply() === drops().length;
    const ownTurn = (): boolean => drops().length % 2 === 0;
    const played = () => record(drops().map((column) => String(column + 1)));
    return (
      <FrameStory
        {...args}
        record={
          args.record === null
            ? null
            : {
                ...args.record,
                moves: played().moves,
                movers: played().movers,
                displayedPly: ply(),
              }
        }
        status={
          args.status === null
            ? null
            : {
                ...args.status,
                description: ownTurn()
                  ? 'Red circle to move.'
                  : 'Yellow diamond to move.',
                emphasis: ownTurn() ? 'yours' : 'neutral',
              }
        }
        table={{
          ...args.table,
          near:
            args.table.near === null
              ? null
              : { ...args.table.near, deciding: ownTurn() },
          others: args.table.others.map((seat) => ({
            ...seat,
            deciding: !ownTurn(),
          })),
        }}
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
