import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { t } from '@lingui/core/macro';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameClock } from '@pkgs/game-ui-client-ts/game-clock';
import {
  GAME_PLAYER_CHIP_AVATAR_SIZE,
  GamePlayerChip,
  GamePlayerRail,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import {
  GAME_TABLE_SEAT_AVATAR_SIZE,
  GameTableSeat,
} from '@pkgs/game-ui-client-ts/game-table-seat';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { FrameHolderAvatar, FrameHolderName } from './game-frame-people';
import {
  ChipSeatTags,
  OwnSeatMark,
  PlaySeatTags,
} from './game-frame-seat-tags';
import type {
  FrameClock,
  FramePeople,
  FramePlaySeat,
  FrameSeat,
  FrameTable,
} from './game-frame-view-types';

type Choose = (input: GameSessionInput) => Promise<void>;

/** One side's clock. An untimed game has none: its status line says so. */
export function FrameSeatClock(props: {
  readonly seat: FrameSeat;
  readonly clock: FrameClock;
}): JSX.Element {
  return (
    <GameClock
      active={props.clock.active}
      label={props.seat.sideLabel}
      value={props.clock.value}
      dataSet={{ testid: `game-session-${props.seat.side}-clock` }}
      ariaLabel={props.seat.sideLabel}
    />
  );
}

function SeatReclaim(props: {
  readonly seat: FramePlaySeat;
  readonly onChoose: Choose;
}): JSX.Element {
  return (
    <Show when={props.seat.reclaim}>
      <GameActionButton
        title={<Trans>Take back my side</Trans>}
        variant="solid"
        dataSet={{ testid: 'game-session-reclaim' }}
        operation={() => props.onChoose({ operation: 'reclaim' })}
      />
    </Show>
  );
}

/**
 * One seat in the list of players. The viewer's own (`own`) says "You" after
 * its name and marks its place as the seat nearest them.
 */
export function FrameSeatChipView(props: {
  readonly seat: FramePlaySeat;
  readonly people?: FramePeople | undefined;
  /** The person's own seat, in a list of every player: tagged `You`. */
  readonly own?: boolean | undefined;
  readonly near?: boolean | undefined;
}): JSX.Element {
  return (
    <GamePlayerChip
      dataSet={{ testid: `game-session-${props.seat.side}` }}
      placeTestId={
        props.own === true || props.near === true
          ? 'game-session-seat-near'
          : undefined
      }
      name={props.seat.plainName}
      nameContent={
        <Text
          variant="inherit"
          testId={`game-session-${props.seat.side}-person`}
        >
          <FrameHolderName
            holder={props.seat.holder}
            plainName={props.seat.plainName}
            people={props.people}
          />
        </Text>
      }
      avatar={
        <FrameHolderAvatar
          holder={props.seat.holder}
          plainName={props.seat.plainName}
          size={GAME_PLAYER_CHIP_AVATAR_SIZE}
          people={props.people}
        />
      }
      nameTag={
        <Show when={props.own === true}>
          <OwnSeatMark />
        </Show>
      }
      swatch={props.seat.swatch}
      swatchLabel={props.seat.sideLabel}
      tags={<ChipSeatTags seat={props.seat} own={props.own === true} />}
      trailing={
        <Show when={props.seat.clock}>
          {(clock) => <FrameSeatClock seat={props.seat} clock={clock()} />}
        </Show>
      }
      stat={props.seat.stat}
      state={props.seat.state}
      active={props.seat.deciding}
      onPress={props.seat.onPress}
    />
  );
}

type TableProps = {
  readonly table: FrameTable;
  readonly people?: FramePeople | undefined;
  readonly onChoose: Choose;
  /** The viewer's own seat; `null` while watching. */
  readonly viewerSide?: string | null | undefined;
};

/**
 * Everyone at the table as one list, the seat nearest the person first;
 * nothing at a solo table. A person whose seat a bot is holding takes it
 * back from here.
 */
export function FramePlayersView(props: TableProps): JSX.Element {
  return (
    <Show when={props.table.near}>
      {(near) => (
        <>
          <Show when={props.table.shape !== 'board'}>
            <GamePlayerRail aria-label={t`Players`}>
              <FrameSeatChipView
                seat={near()}
                people={props.people}
                near
                own={props.viewerSide === near().side}
              />
              <For keyed={false} each={props.table.others}>
                {(seat) => (
                  <FrameSeatChipView seat={seat()} people={props.people} />
                )}
              </For>
            </GamePlayerRail>
          </Show>
          <SeatReclaim seat={near()} onChoose={props.onChoose} />
        </>
      )}
    </Show>
  );
}

/**
 * One player at their place at a table the board draws itself: their
 * avatar and name, `You` for the person's own, a stand-in or a secret
 * choice made, and the game's own facts (the seat's name). Whether the seat
 * still chooses, and whose turn it is, the table itself says.
 */
export function FrameBoardSeatView(
  props: Omit<TableProps, 'onChoose'> & { readonly side: string }
): JSX.Element {
  const seat = (): FramePlaySeat | null =>
    [props.table.near, ...props.table.others].find(
      (each) => each?.side === props.side
    ) ?? null;
  const own = (): boolean =>
    props.viewerSide !== null &&
    props.viewerSide !== undefined &&
    props.side === props.viewerSide;
  return (
    <Show when={seat()}>
      {(shown) => (
        <GameTableSeat
          dataSet={{ testid: `game-session-${shown().side}` }}
          placeTestId={
            shown().side === props.table.near?.side
              ? 'game-session-seat-near'
              : undefined
          }
          name={
            <Text
              variant="inherit"
              testId={`game-session-${shown().side}-person`}
            >
              <FrameHolderName
                holder={shown().holder}
                plainName={shown().plainName}
                people={props.people}
              />
            </Text>
          }
          avatar={
            <FrameHolderAvatar
              holder={shown().holder}
              plainName={shown().plainName}
              size={GAME_TABLE_SEAT_AVATAR_SIZE}
              people={props.people}
            />
          }
          nameTag={
            <Show when={own()}>
              <OwnSeatMark />
            </Show>
          }
          tags={<PlaySeatTags seat={{ ...shown(), choosing: false }} />}
          onPress={shown().onPress}
        />
      )}
    </Show>
  );
}
