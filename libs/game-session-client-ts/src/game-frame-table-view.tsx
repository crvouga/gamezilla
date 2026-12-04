import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { t } from '@lingui/core/macro';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameClock } from '@pkgs/game-ui-client-ts/game-clock';
import {
  GAME_PLAYER_COMPACT_AVATAR_SIZE,
  GamePlayerBar,
} from '@pkgs/game-ui-client-ts/game-player-bar';
import type { GameSeatStat } from '@pkgs/game-ui-client-ts/game-player-parts';
import {
  GAME_PLAYER_CHIP_AVATAR_SIZE,
  GamePlayerChip,
  GamePlayerRail,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import {
  GameSessionIdentity,
  GameSessionParticipant,
  GameSessionParticipants,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import {
  GAME_TABLE_SEAT_AVATAR_SIZE,
  GameTableSeat,
} from '@pkgs/game-ui-client-ts/game-table-seat';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import { FrameHolderAvatar, FrameHolderName } from './game-frame-people';
import {
  ChipSeatTags,
  OwnSeatMark,
  PlaySeatTags,
} from './game-frame-seat-tags';
import { frameUsesRail } from './game-frame-table';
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

type SeatProps = {
  readonly seat: FramePlaySeat;
  /** The person's own seat, in a list of every player: tagged `You`. */
  readonly own?: boolean | undefined;
  /** The seat's figure on one quiet line, in a list beside an arena. */
  readonly quietStat?: boolean | undefined;
  readonly people?: FramePeople | undefined;
  readonly onChoose: Choose;
  /** The viewer's own seat; `null` while watching. */
  readonly viewerSide?: string | null | undefined;
};

export function seatShowsTurn(seat: FramePlaySeat | null | undefined): boolean {
  return seat !== null && seat !== undefined && seat.deciding && !seat.choosing;
}

function SeatTurnLabel(props: {
  readonly seat: FramePlaySeat;
  readonly viewerSide?: string | null | undefined;
}): JSX.Element {
  return (
    <Show when={props.seat.side !== props.viewerSide}>
      <Trans>To move</Trans>
    </Show>
  );
}

/**
 * One seat as a full strip: who holds it, its look (named by its side), its
 * facts, its figure and its clock. The seat nearest the person, and the one opponent
 * across a two-seat board.
 */
export function FrameSeatStripView(props: SeatProps): JSX.Element {
  return (
    <GamePlayerBar
      density="compact"
      dataSet={{ testid: `game-session-${props.seat.side}` }}
      name={<SeatStripName seat={props.seat} people={props.people} />}
      avatar={<SeatStripAvatar seat={props.seat} people={props.people} />}
      nameTag={
        <Show when={props.own === true}>
          <OwnSeatMark />
        </Show>
      }
      swatch={props.seat.swatch}
      swatchLabel={props.seat.sideLabel}
      tags={<PlaySeatTags seat={props.seat} />}
      tagsPlacement={props.quietStat === true ? 'inline' : 'below'}
      plainName={props.seat.plainName}
      stat={props.seat.stat}
      statStyle={props.quietStat === true ? 'inline' : 'figure'}
      state={props.seat.state}
      trailing={
        props.seat.clock === null ? undefined : (
          <FrameSeatClock seat={props.seat} clock={props.seat.clock} />
        )
      }
      active={props.seat.deciding}
      turnLabel={
        <Show when={seatShowsTurn(props.seat)}>
          <SeatTurnLabel seat={props.seat} viewerSide={props.viewerSide} />
        </Show>
      }
      onPress={props.seat.onPress}
    >
      <SeatStripReclaim seat={props.seat} onChoose={props.onChoose} />
    </GamePlayerBar>
  );
}

function SeatStripName(props: {
  readonly seat: FramePlaySeat;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  return (
    <Text variant="inherit" testId={`game-session-${props.seat.side}-person`}>
      <GameSessionIdentity name={props.seat.plainName}>
        <FrameHolderName
          holder={props.seat.holder}
          plainName={props.seat.plainName}
          people={props.people}
        />
      </GameSessionIdentity>
    </Text>
  );
}

function SeatStripAvatar(props: {
  readonly seat: FramePlaySeat;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  return (
    <FrameHolderAvatar
      holder={props.seat.holder}
      plainName={props.seat.plainName}
      size={GAME_PLAYER_COMPACT_AVATAR_SIZE}
      people={props.people}
    />
  );
}

function SeatStripReclaim(props: {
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

function chipStat(seat: FramePlaySeat): GameSeatStat | null {
  if (seat.stat !== null) return seat.stat;
  return seat.clock === null
    ? null
    : { label: t`Time`, value: seat.clock.value };
}

/**
 * One seat at a table of three or more, as a compact chip in the rail. The
 * viewer's own (`own`) says "You" after its name and marks its place as the
 * seat nearest them.
 */
export function FrameSeatChipView(
  props: Omit<SeatProps, 'onChoose'> & {
    readonly own?: boolean | undefined;
    readonly near?: boolean | undefined;
  }
): JSX.Element {
  return (
    <GameSessionParticipant name={props.seat.plainName}>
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
        tags={
          <>
            <ChipSeatTags seat={props.seat} own={props.own === true} />
            <Show when={props.seat.stat !== null && props.seat.clock}>
              {(clock) => <FrameSeatClock seat={props.seat} clock={clock()} />}
            </Show>
          </>
        }
        stat={chipStat(props.seat)}
        state={props.seat.state}
        active={props.seat.deciding}
        onPress={props.seat.onPress}
      />
    </GameSessionParticipant>
  );
}

type TableProps = {
  readonly table: FrameTable;
  readonly people?: FramePeople | undefined;
  readonly onChoose: Choose;
  /** The viewer's own seat; `null` while watching. */
  readonly viewerSide?: string | null | undefined;
  /**
   * A phone: a board that names its players draws no seats, and a game
   * that opts in seats even two players as a rail of chips.
   */
  readonly compact?: boolean | undefined;
};

function nearInRail(props: TableProps): FramePlaySeat | null {
  const near = props.table.near;
  return frameUsesRail(
    props.table.shape,
    props.compact,
    props.table.seatLayout
  ) &&
    near !== null &&
    !near.reclaim
    ? near
    : null;
}

export function tableShowsTurn(
  table: FrameTable,
  compact?: boolean | undefined
): boolean {
  if (table.shape === 'board') return false;
  if (compact === true && table.named === true) return false;
  const nearStrip =
    nearInRail({ table, compact, onChoose: async () => undefined }) === null;
  return (
    (nearStrip && seatShowsTurn(table.near)) ||
    (table.shape === 'strip' &&
      !frameUsesRail(table.shape, compact, table.seatLayout) &&
      seatShowsTurn(table.others[0]))
  );
}

function namedOnBoard(props: TableProps): boolean {
  return props.compact === true && props.table.named === true;
}

/**
 * The other seats, above the board: the one opponent's full strip, or a
 * rail of chips at a bigger table; nothing at a solo table.
 */
export function FrameOthersView(props: TableProps): JSX.Element {
  return (
    <Switch>
      <Match when={namedOnBoard(props)}>{null}</Match>
      <Match
        when={
          props.table.shape === 'strip' &&
          !frameUsesRail(
            props.table.shape,
            props.compact,
            props.table.seatLayout
          ) &&
          props.table.others[0]
        }
      >
        {(seat) => (
          <FrameSeatStripView
            seat={seat()}
            own={seat().side === props.viewerSide}
            quietStat={props.compact}
            people={props.people}
            onChoose={props.onChoose}
            viewerSide={props.viewerSide}
          />
        )}
      </Match>
      <Match
        when={frameUsesRail(
          props.table.shape,
          props.compact,
          props.table.seatLayout
        )}
      >
        <FrameOthersRail {...props} />
      </Match>
    </Switch>
  );
}

function FrameOthersRail(props: TableProps): JSX.Element {
  return (
    <GameSessionParticipants>
      <GamePlayerRail
        scoreRail={props.table.seatLayout === 'score-rail'}
        aria-label={nearInRail(props) === null ? t`Other players` : t`Players`}
      >
        <Show when={nearInRail(props)}>
          {(near) => (
            <FrameSeatChipView
              seat={near()}
              people={props.people}
              near
              own={props.viewerSide === near().side}
            />
          )}
        </Show>
        <For keyed={false} each={props.table.others}>
          {(seat) => <FrameSeatChipView seat={seat()} people={props.people} />}
        </For>
      </GamePlayerRail>
    </GameSessionParticipants>
  );
}

function nearStrip(props: TableProps): FramePlaySeat | null {
  const near = props.table.near;
  if (props.table.shape === 'board' || namedOnBoard(props))
    return near?.reclaim === true ? near : null;
  return nearInRail(props) === null ? near : null;
}

/**
 * The seat below the board, nearest the person holding the device (on a
 * phone at a bigger table it leads the rail above instead).
 */
export function FrameNearSeatView(props: TableProps): JSX.Element {
  return (
    <Show when={nearStrip(props)}>
      {(seat) => (
        <StackVertical testId="game-session-seat-near">
          <FrameSeatStripView
            seat={seat()}
            own={seat().side === props.viewerSide}
            quietStat={props.compact}
            people={props.people}
            onChoose={props.onChoose}
            viewerSide={props.viewerSide}
          />
        </StackVertical>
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
  props: Omit<TableProps, 'onChoose' | 'compact'> & { readonly side: string }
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
      {(shown) => {
        const marked = (): boolean => !(own() && shown().reclaim);
        return (
          <GameTableSeat
            dataSet={
              marked() ? { testid: `game-session-${shown().side}` } : undefined
            }
            placeTestId={
              own() && marked() ? 'game-session-seat-near' : undefined
            }
            name={
              <Text
                variant="inherit"
                testId={
                  marked() ? `game-session-${shown().side}-person` : undefined
                }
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
        );
      }}
    </Show>
  );
}
