import {
  type RelayAction,
  type RelayRun,
  relayRows,
} from '@libs/sokoban-shared-ts/relay-room';
import {
  type Depot,
  delivered,
  type Frame,
  powered,
  readDepot,
  stepRelay,
} from '@libs/sokoban-shared-ts/relay-rules';
import type { SokobanDirection } from '@libs/sokoban-shared-ts/sokoban-types';
import { DirectionPad } from '@pkgs/game-board-ui-client-ts/direction-pad';
import {
  TileBoard,
  type TileBoardPiece,
  type TileBoardTile,
} from '@pkgs/game-board-ui-client-ts/tile-board';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { WarehouseFit } from '@pkgs/sokoban-board-client-ts/fit';
import { useWarehouseGestures } from '@pkgs/sokoban-board-client-ts/gestures';
import { relayArt } from '@pkgs/sokoban-board-client-ts/relay';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';

export type Controls = { repeat: boolean; tap: boolean; pad: boolean };
export type RelayProps = Controls & {
  run: RelayRun;
  identity: string;
  disabled: boolean;
  send: (action: RelayAction) => void;
};

export function useLegend() {
  const { t } = useLingui();
  return (): Record<string, string> => ({
    '1': t`Robot 1`,
    '2': t`Robot 2`,
    ' ': t`Floor`,
    '#': t`Wall`,
    '.': t`Goal`,
    $: t`Crate`,
    '~': t`Ice`,
    H: t`Heavy`,
    '0': t`Portal A`,
    '9': t`Portal B`,
    '!': t`Switch`,
    '|': t`Gate`,
    open: t`Open gate`,
    D: t`Lock`,
    k: t`Key`,
  });
}

function hasArt(key: string): key is keyof typeof relayArt {
  return Object.hasOwn(relayArt, key);
}
export function artOf(key: string) {
  return hasArt(key) ? relayArt[key] : undefined;
}

function pieces(board: Depot, frame: Frame, seat: number): TileBoardPiece[] {
  const piece = (
    id: string,
    at: number,
    key: string,
    tone: TileBoardPiece['tone']
  ) => ({
    id,
    column: at % board.width,
    row: Math.floor(at / board.width),
    tone,
    glyph: key,
    art: artOf(key),
  });
  return [
    ...frame.boxes.map((at, i) =>
      piece(
        'crate' + String(i),
        at,
        board.cargo[i]?.symbol ?? '$',
        board.floor[at] === '.' ? 'settled' : 'object'
      )
    ),
    ...frame.bots.map((at, i) =>
      piece(
        'robot' + String(i),
        at,
        (seat === i ? 'self' : '') + String(i + 1),
        'actor'
      )
    ),
  ];
}

function floorAt(tile: string, used: boolean, on: boolean) {
  if (used || '12$~H'.includes(tile)) return ' ';
  return tile === '|' && on ? 'open' : tile;
}

function tiles(
  board: Depot,
  frame: Frame,
  names: Record<string, string>
): TileBoardTile[] {
  const on = powered(board, frame);
  const occupants = new Map(
    frame.boxes.map((at, i) => [at, board.cargo[i]?.symbol])
  );
  frame.bots.forEach((at, i) => occupants.set(at, String(i + 1)));
  const used = new Set(frame.used);
  return board.floor.split('').map((tile, i) => {
    const key = floorAt(tile, used.has(i), on);
    const art = artOf(key);
    const occupant = occupants.get(i);
    const label = [
      String.fromCharCode(65 + (i % board.width)) +
        String(Math.floor(i / board.width) + 1),
      names[key],
      occupant && names[occupant],
    ]
      .filter(Boolean)
      .join(' ');
    return {
      label,
      terrain: tile === '#' ? 'solid' : 'open',
      marked: !!art,
      ...(art ? { markArt: art } : {}),
    };
  });
}

function nearby(
  at: number,
  target: number,
  width: number
): SokobanDirection | undefined {
  if (target === at - width) return 'up';
  if (target === at + width) return 'down';
  if (Math.floor(at / width) !== Math.floor(target / width)) return;
  if (target === at + 1) return 'right';
  if (target === at - 1) return 'left';
  return;
}

function useRelayCues(props: RelayProps, board: () => Depot) {
  const cue = useGameCuePort();
  let previous = props.run;
  createEffect(
    () => props.run,
    (run) => {
      if (
        run.level === previous.level &&
        run.frame.moves === previous.frame.moves + 1
      ) {
        const home =
          delivered(board(), previous.frame) < delivered(board(), run.frame);
        cue.play(
          delivered(board(), run.frame) === run.frame.boxes.length
            ? 'puzzle-solved'
            : home
              ? 'crate-home'
              : run.frame.pushes > previous.frame.pushes
                ? 'push'
                : 'move'
        );
      }
      previous = run;
    }
  );
}

function useRelayInput(props: RelayProps) {
  const cue = useGameCuePort();
  const seat = () =>
    props.disabled ? -1 : props.run.players.indexOf(props.identity);
  const rows = createMemo(() => relayRows(props.run).join('\n'));
  const board = createMemo(() => readDepot(rows().split('\n')));
  const [refused, setRefused] = createSignal(-1);
  const frame = () => props.run.frame;
  const count = () => delivered(board(), frame());
  const solved = () => count() === frame().boxes.length;
  function step(direction: SokobanDirection, repeated = false) {
    const index = seat();
    if ((index !== 0 && index !== 1) || solved() || (repeated && !props.repeat))
      return;
    if (!stepRelay(board(), frame(), index, direction)) {
      if (!repeated) cue.play('refused');
      setRefused(props.run.revision);
      return;
    }
    props.send({ type: 'move', direction });
  }
  const gestures = useWarehouseGestures({
    puzzle: board,
    columns: () => board().width,
    rows: () => board().floor.length / board().width,
    step,
    tap: (target) => {
      const at = frame().bots[seat()];
      if (!props.tap || at === undefined) return;
      const direction = nearby(at, target, board().width);
      if (direction) step(direction);
    },
  });
  useRelayCues(props, board);
  return {
    board,
    seat,
    frame,
    step,
    gestures,
    count,
    solved,
    blocked: () => refused() === props.run.revision,
  };
}

export function RelayBoard(props: RelayProps) {
  const { t } = useLingui();
  const legend = useLegend();
  const { board, seat, frame, step, gestures, count, solved, blocked } =
    useRelayInput(props);
  const cells = createMemo(() => tiles(board(), frame(), legend()));
  const actors = createMemo(() => pieces(board(), frame(), seat()));
  return (
    <StackVertical align="center" gap="sm">
      <TileBoard
        boardTheme="warehouse"
        label={t`Co-op warehouse`}
        testId="relay-board"
        columns={board().width}
        rows={board().floor.length / board().width}
        tiles={cells()}
        pieces={actors()}
        bindPointerInput={gestures.bind}
        onDirection={step}
        boardTool={<WarehouseFit label={t`Fit board`} onFit={gestures.fit} />}
        inputDescription={t`Use arrows, WASD or swipe. Pinch or hold to zoom.`}
      />
      <P role="status" variant="label">
        {solved()
          ? t`All crates delivered!`
          : blocked()
            ? t`Blocked. Check the path or wait for your partner.`
            : t`${count()} / ${frame().boxes.length} delivered · ${frame().moves} moves · ${frame().keys} keys`}
      </P>
      <Show when={seat() >= 0 && props.pad && !solved()}>
        <DirectionPad
          size="xl"
          layout="arrows"
          repeat={props.repeat}
          labels={{
            up: t`Move up`,
            right: t`Move right`,
            down: t`Move down`,
            left: t`Move left`,
          }}
          disabled={false}
          testId="relay-move"
          onDirection={step}
        />
      </Show>
    </StackVertical>
  );
}
