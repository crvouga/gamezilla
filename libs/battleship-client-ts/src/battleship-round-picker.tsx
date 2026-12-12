import { cellCoordinates } from '@libs/battleship-shared-ts/battleship-board';
import {
  POWERS,
  type Power,
  type Round,
  roundCells,
} from '@libs/battleship-shared-ts/battleship-rounds';
import { t } from '@lingui/core/macro';
import type { CellGridCell } from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { GLYPHS } from './battleship-copy';

const marks = { single: '◎', row: '↔', column: '↕', pulse: '✚' };

function direction(anchor: string, cell: string): Round | null {
  const a = cellCoordinates(anchor);
  const b = cellCoordinates(cell);
  if (!a || !b) return null;
  const x = Math.abs(a.column - b.column);
  const y = Math.abs(a.row - b.row);
  if (Math.max(x, y) > 1) return null;
  if (x && y) return 'pulse';
  if (x) return 'row';
  return y ? 'column' : 'single';
}

function label(round: Round) {
  return { single: t`Single`, row: t`Row`, column: t`Column`, pulse: t`Pulse` }[
    round
  ];
}

export function createRoundAim(input: {
  enabled: () => boolean;
  spent: () => readonly Power[];
  reset: () => void;
  start: (cell: string, round: Round) => void;
  sync: () => void;
}) {
  const [anchor, setAnchor] = createSignal<string | null>(() => {
    input.sync();
    return null;
  });
  const available = () =>
    input.enabled() && input.spent().length < POWERS.length;
  const choice = (origin: string, cell: string) => {
    const round = direction(origin, cell);
    return round && round !== 'single' && input.spent().includes(round)
      ? null
      : round;
  };
  const cancel = () => {
    setAnchor(null);
    input.reset();
  };
  const aim = (cell: string) => {
    const origin = anchor();
    const selected = origin && choice(origin, cell);
    if (!available()) input.start(cell, 'single');
    else if (origin && selected) {
      setAnchor(null);
      input.start(origin, selected);
    } else {
      input.reset();
      setAnchor(cell);
    }
  };
  const decorate = (cells: readonly CellGridCell[]) => {
    const origin = anchor();
    if (!origin) return cells;
    return cells.map((cell) => {
      const round = choice(origin, cell.id);
      if (!round) return cell;
      const name = label(round);
      const at = origin.toUpperCase();
      return {
        ...cell,
        enabled: true,
        glyph: marks[round],
        tone: 'open' as const,
        emphasis: 'preview' as const,
        label: t`${name} at ${at}`,
      };
    });
  };
  return { anchor, aim, cancel, decorate, available };
}

export function RoundHint(props: {
  anchor: string | null;
  spent: readonly Power[];
  testId: string;
}): JSX.Element {
  const left = () =>
    POWERS.filter((power) => !props.spent.includes(power))
      .map((power) => marks[power] + ' ' + label(power))
      .join('  ');
  return (
    <P
      variant="caption"
      role="status"
      dataSet={{ 'battleship-rounds': 'true' }}
      align="center"
      aria-live="polite"
      testId={`${props.testId}-patterns`}
    >
      {props.anchor
        ? t`${props.anchor.toUpperCase()} · ◎ Single`
        : t`Tap a center`}{' '}
      · {left()}
    </P>
  );
}

export function markAim(
  cells: readonly CellGridCell[],
  target: string | null,
  round: Round
): readonly CellGridCell[] {
  if (target === null) return cells;
  const footprint = roundCells(
    round,
    target,
    new Set(cells.filter((c) => c.tone !== 'open').map((c) => c.id))
  );
  return cells.map((cell) =>
    footprint.includes(cell.id)
      ? { ...cell, emphasis: 'preview', glyph: GLYPHS.aiming }
      : cell
  );
}
