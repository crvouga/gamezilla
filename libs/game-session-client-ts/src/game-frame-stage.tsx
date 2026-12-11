import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { GameTableSeats } from '@pkgs/game-ui-client-ts/game-table-seat';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { FrameErrorView } from './game-frame-status-view';
import {
  FrameBoardSeatView,
  FrameNearSeatView,
  FrameOthersView,
} from './game-frame-table-view';
import type { FramePlaySeat, FrameTable } from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

function seatInforms(seat: FramePlaySeat): boolean {
  return seat.stat !== null || seat.clock !== null || seat.reclaim;
}

function coached(props: Props): boolean {
  return props.place.screen === 'moves'
    ? props.coachReview != null
    : props.coach?.on === true;
}

function seatsGoWithoutSaying(props: Props): boolean {
  const { near, others, shape } = props.table;
  return (
    shape === 'strip' &&
    props.viewerSide !== null &&
    (props.mode === 'vs-bot' || coached(props)) &&
    ![near, ...others].some((seat) => seat !== null && seatInforms(seat))
  );
}

function stageTable(props: Props): FrameTable {
  if (seatsGoWithoutSaying(props))
    return { ...props.table, shape: 'none', near: null, others: [] };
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
  const mode = useLayoutMode();
  const compact = (): boolean => mode() !== 'wide';
  return (
    <GameBoardStage
      seatCount={props.table.others.length + Number(props.table.near !== null)}
      information={props.information}
      viewportFit={props.boardFit}
      align={props.boardAlign}
      workspace={props.boardWorkspace}
      dataSet={{
        ...props.boardState,
        testid: 'game-session-public',
      }}
      others={
        <>
          <FrameOthersView
            table={stageTable(props)}
            people={props.people}
            onChoose={props.onChoose}
            viewerSide={props.viewerSide}
            compact={compact()}
          />
        </>
      }
      feedback={
        <Show when={props.place.screen === 'stage' ? props.error : ''}>
          {(reason) => <FrameErrorView text={reason()} line />}
        </Show>
      }
      tools={
        <Show when={props.place.screen === 'stage'}>
          <GameActionBar items={props.play.leadingBoardActions} />
          <Show when={!(props.stopped && props.onReopen !== undefined)}>
            <GameActionBar items={props.play.boardActions} />
          </Show>
        </Show>
      }
      own={
        <FrameNearSeatView
          table={stageTable(props)}
          people={props.people}
          onChoose={props.onChoose}
          viewerSide={props.viewerSide}
          compact={compact()}
        />
      }
    >
      <FrameBoard {...props} />
    </GameBoardStage>
  );
}
