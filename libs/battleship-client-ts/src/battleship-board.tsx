import { parseFleet } from '@libs/battleship-shared-ts/battleship-fleet';
import type { Shot } from '@libs/battleship-shared-ts/battleship-position';
import {
  BATTLESHIP_PREFIX,
  decodeBattleshipPosition,
  otherSide,
  readBattleshipPosition,
} from '@libs/battleship-shared-ts/battleship-position';
import { t } from '@lingui/core/macro';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { FleetRosterShip } from '@pkgs/game-board-ui-client-ts/battleship-fleet-roster';
import {
  CellGridBoard,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { useGameBoardPreview } from '@pkgs/game-ui-client-ts/game-board-stage';
import {
  useGameAmbience,
  useGameCuePort,
} from '@pkgs/turn-game-client-ts/game-cue-port';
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
  LockOnStatus,
} from './battleship-board-panels';
import { COLUMN_LABELS, GLYPHS, ROW_LABELS, sideName } from './battleship-copy';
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

function createAim(props: GameBoardProps) {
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
      props.onAction(cell);
    },
  };
}

function panelLabels(
  viewer: GameSide | null,
  orientation: GameSide
): Record<BoardView, string> {
  if (viewer !== null) return { own: t`Your fleet`, target: t`Targeting` };
  const own = sideName(orientation);
  const target = sideName(otherSide(requireTwoPlayerSide(orientation)));
  return { own: t`${own} waters`, target: t`${target} waters` };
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
 * A watcher sees both as public shot boards, named by side. As a preview
 * (`useGameBoardPreview`) it is one side's waters alone.
 */
export function BattleshipBoard(props: GameBoardProps): JSX.Element {
  const preview = useGameBoardPreview();
  return (
    <Show when={preview()} fallback={<BattleshipPlayBoard {...props} />}>
      <BattleshipPreviewWaters {...props} />
    </Show>
  );
}

function markAim(
  cells: readonly CellGridCell[],
  target: string | null
): readonly CellGridCell[] {
  if (target === null) return cells;
  return cells.map((cell) =>
    cell.id === target
      ? { ...cell, emphasis: 'preview', glyph: GLYPHS.aiming }
      : cell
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

function createLockOn(
  props: GameBoardProps,
  canFire: () => boolean,
  fire: (cell: string) => void
) {
  const cues = useGameCuePort();
  const timers = useTimers();
  const position = createMemo(() => props.position);
  const syncKey = createMemo(() => props.syncKey);
  const [locked, setLocked] = createSignal<string | null>(() => {
    position();
    syncKey();
    return null;
  });
  let countdown: unknown = null;
  const stopCountdown = (): void => {
    if (countdown !== null) timers.clearTimeout(countdown);
    countdown = null;
  };
  const release = (): void => {
    stopCountdown();
    setLocked(null);
  };
  onCleanup(stopCountdown);
  createEffect(canFire, (live) => {
    if (!live) release();
  });
  const lockOn = (cell: string): void => {
    stopCountdown();
    setLocked(cell);
    cues.play('sonar-ping');
    countdown = timers.setTimeout(
      () =>
        untrack(() => {
          countdown = null;
          setLocked(null);
          fire(cell);
        }),
      LOCK_ON_MS
    );
  };
  return {
    locked,
    release,
    toggle: (cell: string): void => {
      if (!canFire()) return;
      if (locked() === cell) release();
      else lockOn(cell);
    },
  };
}

function createPlayTargeting(
  props: GameBoardProps,
  battle: () => PlayBattle,
  interactive: () => boolean
) {
  const aim = createAim(props);
  const lock = createLockOn(
    props,
    () => interactive() && aim.aiming() === null,
    aim.fire
  );
  const [view, setViewRaw] = createSignal<BoardView>('own');
  const setView = (next: BoardView): void => {
    if (next !== 'target') lock.release();
    setViewRaw(next);
  };
  createEffect(
    () => interactive() || battle().winner === props.orientation,
    (targeting) => {
      if (targeting) setViewRaw('target');
    }
  );
  const confirming = () =>
    (interactive() || aim.aiming() !== null) && view() === 'target';
  return {
    aim,
    locked: lock.locked,
    aimAt: lock.toggle,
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
  props: GameBoardProps,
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
  const labels = createMemo(() => panelLabels(viewer(), props.orientation));
  const animate = shotAnimation.use();
  const targetShips = createMemo(() => sunkTargetShipOverlays(outgoing()));
  const targetRoster = createMemo(() => enemyFleetRoster(outgoing()));
  const targetCells = createShotGrid(
    () =>
      shotGridCells({
        shots: outgoing(),
        interactive: interactive() && targeting.aim.aiming() === null,
        aiming: targeting.aim.aiming(),
      }),
    animate
  );
  const aimCells = createMemo(() =>
    markAim(
      targetCells(),
      targeting.aim.aiming() === null ? targeting.locked() : null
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
        firing={props.targeting.aim.aiming()}
        testId={props.testId}
      />
    </Show>
  );
}

function BattleshipPlayBoard(props: GameBoardProps): JSX.Element {
  const battle = createMemo(() => playBattle(props.position));
  const interactive = () => props.interactive && battle().winner === null;
  const targeting = createPlayTargeting(props, battle, interactive);
  const grids = createPlayGrids(props, battle, interactive, targeting);
  useGameAmbience(() =>
    props.sound !== false && battle().winner === null
      ? 'battleship-ocean'
      : null
  );
  return (
    <StackVertical gap="xs" testId={props.testId}>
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
        activeTarget={targeting.aim.aiming() ?? targeting.locked()}
        onAim={targeting.aimAt}
        ships={props.setup !== null}
        inspect={!interactive() && targeting.aim.aiming() === null}
        finished={battle().winner !== null}
        confirmation={() => (
          <PlayConfirmation testId={props.testId} targeting={targeting} />
        )}
      />
    </StackVertical>
  );
}
