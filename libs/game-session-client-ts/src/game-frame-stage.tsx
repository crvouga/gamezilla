import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import {
  BoardPlayerContext,
  type BoardPlayerFocus,
  GameBoardStage,
} from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameTableSeats } from '@pkgs/game-ui-client-ts/game-table-seat';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { FrameErrorView } from './game-frame-status-view';
import { FrameBoardSeatView, FramePlayersView } from './game-frame-table-view';
import type { FramePlaySeat, FrameTable } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

function stageTable(props: Props): FrameTable {
  const table = props.table;
  const still = (seat: FramePlaySeat): FramePlaySeat =>
    seat.deciding ? { ...seat, deciding: false } : seat;
  if (!props.stopped && props.place.screen !== 'moves') return table;
  return {
    ...table,
    near: table.near === null ? null : still(table.near),
    others: table.others.map(still),
  };
}

function FrameBoard(props: Props): JSX.Element {
  return (
    <Show when={props.table.shape === 'board'} fallback={props.board}>
      <GameTableSeats
        seat={(side) => ({
          get name() {
            const table = stageTable(props);
            const seat = [table.near, ...table.others].find(
              (player) => player?.side === side
            );
            return seat?.plainName ?? null;
          },
          content: (
            <FrameBoardSeatView
              table={stageTable(props)}
              people={props.people}
              viewerSide={props.viewerSide}
              side={side}
            />
          ),
        })}
      >
        {props.board}
      </GameTableSeats>
    </Show>
  );
}

export function FrameStage(
  props: Props & { information: JSX.Element }
): JSX.Element {
  const session = useSpaceSessionStatus();
  const [current, register] = createSignal<BoardPlayerFocus | null>(null);
  return (
    <BoardPlayerContext value={{ current, register }}>
      <GameBoardStage
        seatCount={
          props.table.others.length + Number(props.table.near !== null)
        }
        information={props.information}
        viewportFit={props.boardFit}
        align={props.boardAlign}
        workspace={props.boardWorkspace}
        dataSet={{
          ...props.boardState,
          testid: 'game-session-public',
        }}
        players={
          <FramePlayersView
            table={stageTable(props)}
            people={props.people}
            onChoose={props.onChoose}
            viewerSide={props.viewerSide}
          />
        }
        feedback={
          <Show when={props.place.screen === 'stage' ? props.error : ''}>
            {(reason) => <FrameErrorView text={reason()} line />}
          </Show>
        }
        tools={
          <Show when={!session?.readOnly && props.place.screen === 'stage'}>
            <GameActionBar items={props.play.leadingBoardActions} />
            <Show when={!(props.stopped && props.onReopen !== undefined)}>
              <GameActionBar items={props.play.boardActions} />
            </Show>
          </Show>
        }
      >
        <FrameBoard {...props} />
      </GameBoardStage>
    </BoardPlayerContext>
  );
}
