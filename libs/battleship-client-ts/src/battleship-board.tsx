import { parseFleet } from '@libs/battleship-shared-ts/battleship-fleet';
import type { Shot } from '@libs/battleship-shared-ts/battleship-position';
import {
  BATTLESHIP_PREFIX,
  decodeBattleshipPosition,
  otherSide,
  readBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
import {
  hasPowers,
  type Round,
  roundProposal,
} from '@libs/battleship-shared-ts/battleship-rounds';
import { t } from '@lingui/core/macro';
import {
  createTimedValue,
  useClock,
  useTimers,
} from '@pkgs/clock-client-ts/solid';
import type { FleetRosterShip } from '@pkgs/game-board-ui-client-ts/battleship-fleet-roster';
import { CellGridBoard } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { useGameBoardPreview } from '@pkgs/game-ui-client-ts/game-board-stage';
import {
  useGameAmbience,
  useGameCuePort,
} from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameFrameSeat } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type GameSide,
  requireTwoPlayerSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  Show,
  untrack,
} from 'solid-js';
import {
  BattlePanels,
  type BoardView,
  createView,
  LockOnStatus,
} from './battleship-board-panels';
import { COLUMN_LABELS, ROW_LABELS, sideName } from './battleship-copy';
import {
  enemyFleetRoster,
  ownFleetRoster,
  ownShipOverlays,
  sunkTargetShipOverlays,
} from './battleship-fleet-art';
import {
  createShotGrid,
  fleetGridCells,
  shotGridCells,
} from './battleship-grid-cells';
import { shotAnimation, useBoardAids } from './battleship-preferences';
import { createRoundAim, markAim, RoundHint } from './battleship-target-grid';

function createAim(props: GameBoardProps, round: () => Round) {
  const [pending, setPending] = createSignal<{
    readonly cell: string;
    readonly position: string;
    readonly syncKey: number;
  } | null>(null);
  return {
    aiming: (): string | null => {
      const current = pending();
      return current !== null &&
        current.position === props.position &&
        current.syncKey === props.syncKey
        ? current.cell
        : null;
    },
    fire: (cell: string): void => {
      setPending({ cell, position: props.position, syncKey: props.syncKey });
      props.onAction(roundProposal(round(), cell));
    },
  };
}

export type BattleshipBoardProps = GameBoardProps & {
  readonly seats?: readonly GameFrameSeat[] | undefined;
};

function watersOf(
  side: GameSide,
  seats: readonly GameFrameSeat[] | undefined
): string {
  const name = seats?.find((seat) => seat.side === side)?.name?.trim();
  if (name === undefined || name === '') {
    const fleet = sideName(side);
    return t`${fleet} waters`;
  }
  return t`${name}’s waters`;
}

function panelLabels(
  viewer: GameSide | null,
  orientation: GameSide,
  seats: readonly GameFrameSeat[] | undefined
): Record<BoardView, string> {
  if (viewer !== null) return { own: t`Your fleet`, target: t`Targeting` };
  const rival = otherSide(requireTwoPlayerSide(orientation));
  return { own: watersOf(orientation, seats), target: watersOf(rival, seats) };
}

function BattleshipPreviewWaters(props: GameBoardProps): JSX.Element {
  const aids = useBoardAids();
  const shots = createMemo(
    () =>
      (
        readBattleshipPosition(props.position) ??
        decodeBattleshipPosition(BATTLESHIP_PREFIX)
      ).shots[otherSide(requireTwoPlayerSide(props.orientation))]
  );
  const cells = createMemo(() =>
    shotGridCells({
      shots: shots(),
      interactive: false,
      aiming: null,
    })
  );
  const sunk = createMemo(() => sunkTargetShipOverlays(shots()));
  return (
    <CellGridBoard
      battleshipSurface="target"
      battleshipShips={sunk()}
      fill
      label={t`${sideName(props.orientation)} waters`}
      testId={props.testId}
      cellTestId={(cell) => `${props.testId}-${cell}`}
      columnLabels={COLUMN_LABELS}
      rowLabels={ROW_LABELS}
      coordinates={aids().coordinates}
      cells={cells()}
    />
  );
}

/**
 * Two boards: the viewer's own waters (their fleet, from their own setup
 * only, and the shots fired at it) and the rival's (only the public shots).
 * A watcher sees both as public shot boards, named by player. As a preview
 * (`useGameBoardPreview`) it is one side's waters alone.
 */
export function BattleshipBoard(props: BattleshipBoardProps): JSX.Element {
  const preview = useGameBoardPreview();
  return (
    <Show when={preview()} fallback={<BattleshipPlayBoard {...props} />}>
      <BattleshipPreviewWaters {...props} />
    </Show>
  );
}

function playBattle(position: GameBoardProps['position']) {
  return (
    readBattleshipPosition(position) ??
    decodeBattleshipPosition(BATTLESHIP_PREFIX)
  );
}

type PlayBattle = ReturnType<typeof playBattle>;

export const LOCK_ON_MS = 900;

const LOCK_ON_TICK_MS = 50;

function createLockCountdown(deadline: () => number | null) {
  return createTimedValue(
    (now) => {
      const until = deadline();
      return until === null
        ? 0
        : Math.min(1, Math.max(0, (until - now) / LOCK_ON_MS));
    },
    (left, now) => (left > 0 ? now + LOCK_ON_TICK_MS : null)
  );
}

function createLockState(props: GameBoardProps) {
  const position = createMemo(() => props.position);
  const syncKey = createMemo(() => props.syncKey);
  return createSignal<{
    readonly cell: string;
    readonly deadline: number;
  } | null>(() => {
    position();
    syncKey();
    return null;
  });
}

function createLockOn(
  props: GameBoardProps,
  canFire: () => boolean,
  fire: (cell: string) => void
) {
  const cues = useGameCuePort();
  const clock = useClock();
  const timers = useTimers();
  const [lock, setLock] = createLockState(props);
  const locked = (): string | null => lock()?.cell ?? null;
  const remaining = createLockCountdown(() => lock()?.deadline ?? null);
  let countdown: unknown = null;
  const stopCountdown = (): void => {
    if (countdown !== null) timers.clearTimeout(countdown);
    countdown = null;
  };
  const release = (): void => {
    stopCountdown();
    setLock(null);
  };
  onCleanup(stopCountdown);
  createEffect(canFire, (live) => {
    if (!live) release();
  });
  const lockOn = (cell: string): void => {
    stopCountdown();
    setLock({ cell, deadline: clock.now() + LOCK_ON_MS });
    cues.play('sonar-ping');
    countdown = timers.setTimeout(
      () =>
        untrack(() => {
          countdown = null;
          if (locked() !== cell || !canFire()) return;
          setLock(null);
          fire(cell);
        }),
      LOCK_ON_MS
    );
  };
  return {
    locked,
    remaining,
    release,
    lockOn: (cell: string): void => {
      if (canFire()) lockOn(cell);
    },
    toggle: (cell: string): void => {
      if (!canFire()) return;
      if (locked() === cell) release();
      else lockOn(cell);
    },
  };
}

function createShotQueue(
  props: GameBoardProps,
  battle: () => PlayBattle,
  interactive: () => boolean,
  lock: ReturnType<typeof createLockOn>
) {
  const queueable = createMemo(
    () =>
      props.setup !== null &&
      !interactive() &&
      battle().winner === null &&
      battle().turn !== requireTwoPlayerSide(props.orientation)
  );
  const [queued, setQueued] = createSignal<string | null>(null);
  const fired = (cell: string): boolean =>
    battle().shots[requireTwoPlayerSide(props.orientation)].some(
      (shot) => shot.cell === cell
    );
  createEffect(
    () => ({ live: interactive(), over: battle().winner !== null }),
    ({ live, over }) =>
      untrack(() => {
        const next = queued();
        if (over) setQueued(null);
        if (!live || next === null) return;
        setQueued(null);
        if (!fired(next)) lock.lockOn(next);
      })
  );
  return {
    queueable,
    queued: (): string | null => (queueable() ? queued() : null),
    toggle: (cell: string): void => {
      if (!queueable() || fired(cell)) return;
      setQueued((current) => (current === cell ? null : cell));
    },
    clear: (): void => {
      setQueued(null);
    },
  };
}

function createRoundSelection(props: GameBoardProps, battle: () => PlayBattle) {
  const [selected, setSelected] = createSignal<Round>('single');
  const spent = createMemo(
    () => battle().spent?.[requireTwoPlayerSide(props.orientation)] ?? []
  );
  const round = (): Round => {
    const picked = selected();
    return picked !== 'single' &&
      hasPowers(battle().mode) &&
      !spent().includes(picked)
      ? picked
      : 'single';
  };
  return { round, spent, setSelected };
}
function createPlayTargeting(
  props: GameBoardProps,
  battle: () => PlayBattle,
  interactive: () => boolean
) {
  const { round, spent, setSelected } = createRoundSelection(props, battle);
  const aim = createAim(props, round);
  const lock = createLockOn(
    props,
    () => interactive() && aim.aiming() === null,
    aim.fire
  );
  const queue = createShotQueue(props, battle, interactive, lock);
  const patterns = createRoundAim({
    enabled: () => hasPowers(battle().mode),
    spent,
    sync: () => {
      return [props.position, props.syncKey, props.orientation, interactive()];
    },
    reset: () => {
      lock.release();
      queue.clear();
    },
    start: (cell, next) => {
      setSelected(next);
      if (queue.queueable()) queue.toggle(cell);
      else lock.toggle(cell);
    },
  });
  const { view, setView } = createView(
    props,
    battle,
    interactive,
    patterns.cancel
  );
  const confirming = () =>
    (interactive() || queue.queueable() || aim.aiming() !== null) &&
    (view() === 'target' || queue.queued() !== null);
  return {
    aim,
    round,
    spent,
    patterns,
    locked: lock.locked,
    remaining: lock.remaining,
    queueable: queue.queueable,
    queued: queue.queued,
    aimAt: (cell: string): void => {
      if (lock.locked() === cell || queue.queued() === cell) patterns.cancel();
      else patterns.aim(cell);
    },
    view,
    setView,
    confirming,
  };
}

type PlayTargeting = ReturnType<typeof createPlayTargeting>;

function createOwnGrids(
  fleet: () => ReturnType<typeof parseFleet> | null,
  incoming: () => readonly Shot[],
  animate: () => boolean
) {
  const own = createShotGrid(() => {
    const mine = fleet();
    return mine === null
      ? shotGridCells({ shots: incoming(), interactive: false, aiming: null })
      : fleetGridCells(mine, incoming());
  }, animate);
  const ownShips = createMemo(() => {
    const mine = fleet();
    return mine === null
      ? sunkTargetShipOverlays(incoming())
      : ownShipOverlays(mine, incoming());
  });
  const ownRoster = createMemo<readonly FleetRosterShip[]>(() => {
    const mine = fleet();
    return mine === null
      ? enemyFleetRoster(incoming())
      : ownFleetRoster(mine, incoming());
  });
  return { own, ownShips, ownRoster };
}

function createPlayGrids(
  props: BattleshipBoardProps,
  battle: () => PlayBattle,
  interactive: () => boolean,
  targeting: PlayTargeting
) {
  const fleet = createMemo(() =>
    props.setup === null ? null : parseFleet(props.setup)
  );
  const viewer = () => (props.setup === null ? null : props.orientation);
  const rival = () => otherSide(requireTwoPlayerSide(props.orientation));
  const incoming = () => battle().shots[rival()];
  const outgoing = () =>
    battle().shots[requireTwoPlayerSide(props.orientation)];
  const labels = createMemo(() =>
    panelLabels(viewer(), props.orientation, props.seats)
  );
  const animate = shotAnimation.use();
  const targetShips = createMemo(() => sunkTargetShipOverlays(outgoing()));
  const targetRoster = createMemo(() => enemyFleetRoster(outgoing()));
  const targetCells = createShotGrid(
    () =>
      shotGridCells({
        shots: outgoing(),
        interactive:
          (interactive() || targeting.queueable()) &&
          targeting.aim.aiming() === null,
        aiming: targeting.aim.aiming(),
        queueing: targeting.queueable(),
      }),
    animate
  );
  const aimCells = createMemo(() =>
    targeting.patterns.decorate(
      markAim(
        targetCells(),
        targeting.aim.aiming() === null
          ? (targeting.locked() ?? targeting.queued())
          : null,
        targeting.round()
      )
    )
  );
  return {
    ...createOwnGrids(fleet, incoming, animate),
    labels,
    targetShips,
    targetRoster,
    aimCells,
  };
}

function PlayConfirmation(props: {
  testId: string;
  targeting: PlayTargeting;
}): JSX.Element {
  return (
    <Show when={props.targeting.confirming()}>
      <LockOnStatus
        locked={props.targeting.locked()}
        remaining={props.targeting.remaining()}
        firing={props.targeting.aim.aiming()}
        queueing={props.targeting.queueable()}
        queued={props.targeting.queued()}
        testId={props.testId}
      />
    </Show>
  );
}

function PatternStatus(props: {
  targeting: PlayTargeting;
  testId: string;
  enabled: boolean;
}): JSX.Element {
  return (
    <Show
      when={
        props.targeting.patterns.available() &&
        props.enabled &&
        props.targeting.view() === 'target'
      }
    >
      <RoundHint
        testId={props.testId}
        anchor={props.targeting.patterns.anchor()}
        spent={props.targeting.spent()}
      />
    </Show>
  );
}

function BattleshipPlayBoard(props: BattleshipBoardProps): JSX.Element {
  const battle = createMemo(() => playBattle(props.position));
  const interactive = () => props.interactive && battle().winner === null;
  const targeting = createPlayTargeting(props, battle, interactive);
  const grids = createPlayGrids(props, battle, interactive, targeting);
  const seated = createMemo<boolean>(
    (was) => was === true || props.setup !== null || props.interactive
  );
  useGameAmbience(() =>
    props.sound !== false && battle().winner === null
      ? 'battleship-ocean'
      : null
  );
  return (
    <StackVertical gap="xs" testId={props.testId}>
      <PatternStatus
        targeting={targeting}
        testId={props.testId}
        enabled={seated() && !battle().winner}
      />
      <BattlePanels
        testId={props.testId}
        labels={grids.labels()}
        view={targeting.view()}
        onView={targeting.setView}
        own={grids.own()}
        ownShips={grids.ownShips()}
        ownRoster={grids.ownRoster()}
        target={grids.aimCells()}
        targetShips={grids.targetShips()}
        targetRoster={grids.targetRoster()}
        activeTarget={
          targeting.aim.aiming() ?? targeting.locked() ?? targeting.queued()
        }
        cancelAim={targeting.patterns.cancel}
        onAim={targeting.aimAt}
        ships={props.setup !== null}
        seated={seated()}
        inspect={
          !interactive() &&
          !targeting.queueable() &&
          targeting.aim.aiming() === null
        }
        finished={battle().winner !== null}
        confirmation={() => (
          <PlayConfirmation testId={props.testId} targeting={targeting} />
        )}
      />
    </StackVertical>
  );
}
