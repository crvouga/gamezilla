import {
  type Quoridor,
  quoridorCellName,
  quoridorDistance,
} from '@libs/quoridor-shared-ts/quoridor';
import {
  routePreview,
  routeSquares,
  trialRounds,
} from '@libs/quoridor-shared-ts/quoridor-training';
import { t } from '@lingui/core/macro';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { UndoIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { PAWN_GLYPHS, quoridorPlayerName } from './quoridor-board-cells';
import type {
  BoardViewProps,
  createBoardSelection,
} from './quoridor-selection';

function routeSteps(game: Quoridor, player: number) {
  const steps = new Map<string, number>();
  for (const cell of routeSquares(game, player))
    steps.set(quoridorCellName(cell), quoridorDistance(game, player, cell));
  return steps;
}

export function createRoutes(
  board: BoardViewProps,
  selection: ReturnType<typeof createBoardSelection>
) {
  const [player, setPlayer] = createSignal<number | null>(null);
  const game = board.state.game;
  const preview = createMemo(() =>
    player() === null ? game() : routePreview(game(), selection.previewAction())
  );
  const mark = createRouteMarker();
  const cells = createMemo(() => {
    const seat = player();
    if (seat === null) return selection.cells();
    const steps = routeSteps(preview(), seat);
    const name = quoridorPlayerName(game(), seat);
    return selection.cells().map((cell) => {
      const count = steps.get(cell.id);
      if (count === undefined) return cell;
      return mark(cell, count, name);
    });
  });
  const distance = (seat: number) => {
    const from = quoridorDistance(game(), seat);
    const to = quoridorDistance(preview(), seat);
    return from === to ? String(from) : `${from}→${to}`;
  };
  return { player, setPlayer, cells, distance };
}

export function RouteControls(props: {
  board: BoardViewProps;
  routes: ReturnType<typeof createRoutes>;
  selected: boolean;
}) {
  const game = () => props.board.state.game();
  const canUndo = () =>
    props.board.interactive &&
    !props.selected &&
    props.board.training &&
    trialRounds(game(), props.board.training.start) > 0;

  return (
    <>
      <StackHorizontal gap="xs" align="center" justify="between">
        <Show
          when={props.routes.player() !== null}
          fallback={
            <Button
              title={t`Compare routes`}
              size="sm"
              variant="outline"
              intent="neutral"
              dataSet={{ testid: 'compare-routes' }}
              onClick={() => props.routes.setPlayer(0)}
            />
          }
        >
          <For each={game().pawns.map((_, i) => i)}>
            {(seat) => (
              <RouteButton routes={props.routes} game={game()} seat={seat} />
            )}
          </For>
        </Show>
        <Show when={canUndo()}>
          <IconButton
            label={t`Undo round`}
            size="md"
            tooltip="default"
            dataSet={{ testid: 'undo-round' }}
            onClick={() => props.board.onAction('undo')}
          >
            <UndoIcon size="md" />
          </IconButton>
        </Show>
      </StackHorizontal>
      <Show when={props.routes.player() !== null}>
        <P
          variant="footnote"
          align="center"
        >{t`Steps left, ignoring pawns. Tap the selected route to hide.`}</P>
      </Show>
    </>
  );
}

function RouteButton(props: {
  routes: ReturnType<typeof createRoutes>;
  game: Quoridor;
  seat: number;
}) {
  return (
    <Button
      title={`${PAWN_GLYPHS[props.seat]} ${props.routes.distance(props.seat)}`}
      size="sm"
      intent="neutral"
      variant={props.routes.player() === props.seat ? 'solid' : 'ghost'}
      aria-label={t`${quoridorPlayerName(props.game, props.seat)} distance ${props.routes.distance(props.seat)}`}
      aria-pressed={props.routes.player() === props.seat}
      dataSet={{ testid: `route-${props.seat}` }}
      onClick={() =>
        props.routes.setPlayer(
          props.routes.player() === props.seat ? null : props.seat
        )
      }
    />
  );
}

function createRouteMarker() {
  const markers = new WeakMap<
    CellGridCell,
    { count: number; name: string; marked: CellGridCell }
  >();
  return (cell: CellGridCell, count: number, name: string) => {
    const saved = markers.get(cell);
    if (saved?.count === count && saved.name === name) return saved.marked;
    const label = t`${cell.label}, shortest route for ${name}, ${count} steps remaining`;
    const marked =
      cell.tone === 'occupied' || cell.glyph === '★'
        ? { ...cell, label }
        : { ...cell, label, tone: 'quiet' as const, glyph: String(count) };
    markers.set(cell, { count, name, marked });
    return marked;
  };
}
