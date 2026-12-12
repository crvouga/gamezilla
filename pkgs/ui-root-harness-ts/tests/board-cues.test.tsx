import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test';
import { BattleshipRegionOverview } from '@pkgs/game-board-ui-client-ts/battleship-target-layout';
import CardTableExample from '@pkgs/game-board-ui-client-ts/card-table/card-table.example';
import {
  CellGridBoard,
  type CellGridBoardProps,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import { CellGridPalette } from '@pkgs/game-board-ui-client-ts/cell-grid-palette';
import { DirectionPad } from '@pkgs/game-board-ui-client-ts/direction-pad';
import { DiscDropBoard } from '@pkgs/game-board-ui-client-ts/disc-drop-board';
import { PuzzleGrid } from '@pkgs/game-board-ui-client-ts/puzzle-grid';
import { sequenceTiles } from '@pkgs/game-board-ui-client-ts/puzzle-grid/puzzle-grid.example';
import { TileBoard } from '@pkgs/game-board-ui-client-ts/tile-board';
import { TileRack } from '@pkgs/game-board-ui-client-ts/tile-rack';
import {
  WordTileBoard,
  type WordTileBoardCell,
} from '@pkgs/game-board-ui-client-ts/word-tile-board';
import WordTileBoardExample from '@pkgs/game-board-ui-client-ts/word-tile-board/word-tile-board.example';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';
import { renderUi } from './render';

afterEach(() => {
  mock.restore();
});

function showingPopovers(): void {
  spyOn(document, 'createElement').mockImplementation((tag: string) => {
    const element = document.createElementNS(
      'http://www.w3.org/1999/xhtml',
      tag
    );
    element.showPopover = noop;
    return element;
  });
}

function dragRackTile(releaseOver: () => Element | null): {
  readonly placed: string[];
  readonly heard: UiCue[];
} {
  const placed: string[] = [];
  const heard: UiCue[] = [];
  renderUi(() => (
    <UiCueProvider value={(cue) => heard.push(cue)}>
      <TileRack
        label="Rack"
        testId="rack"
        placement={{
          boardId: 'table',
          swap: (tile, other) => placed.push(`${tile}<->${other}`),
          place: (tile, square) => placed.push(`${tile}@${square}`),
        }}
        tiles={[
          {
            id: '0',
            letter: 'S',
            points: 1,
            selected: false,
            placed: false,
            label: 'S, 1 point',
            enabled: true,
          },
          {
            id: '1',
            letter: 'A',
            points: 1,
            selected: false,
            placed: false,
            label: 'A, 1 point',
            enabled: true,
          },
        ]}
        onActivate={noop}
      />
      <div data-drop-board="table">
        <button
          type="button"
          data-cell="a1"
          data-state="empty"
          aria-disabled="false"
        >
          a1
        </button>
      </div>
    </UiCueProvider>
  ));
  flush();
  spyOn(document, 'elementFromPoint').mockImplementation(releaseOver);
  showingPopovers();
  const tile = screen.getByRole('button', { name: 'S, 1 point' });
  const at = (x: number) => ({
    pointerId: 1,
    isPrimary: true,
    button: 0,
    clientX: x,
    clientY: 0,
  });
  fireEvent.pointerDown(tile, at(0));
  fireEvent.pointerMove(tile, at(40));
  fireEvent.pointerUp(tile, at(40));
  flush();
  return { placed, heard };
}

type Scenario = {
  readonly name: string;
  readonly ui: () => JSX.Element;
  readonly act: () => void;
  readonly cues: readonly UiCue[];
};

const noop = (): void => {};

function press(name: string | RegExp): () => void {
  return () => fireEvent.click(screen.getByRole('button', { name }));
}

function pressRadio(name: string): () => void {
  return () => fireEvent.click(screen.getByRole('radio', { name }));
}

function pressTestId(testId: string): () => void {
  return () => fireEvent.click(screen.getByTestId(testId));
}

function inOrder(...steps: readonly (() => void)[]): () => void {
  return () => {
    for (const step of steps) {
      step();
      flush();
    }
  };
}

function gridCells(enabled: boolean): readonly CellGridCell[] {
  return ['a1', 'b1'].map((id) => ({
    id,
    glyph: '',
    label: `Square ${id}`,
    tone: 'open',
    enabled,
  }));
}

function grid(props: Partial<CellGridBoardProps>, enabled = true): JSX.Element {
  return (
    <CellGridBoard
      label="Grid"
      testId="grid"
      columnLabels={['a', 'b']}
      rowLabels={['1']}
      cells={gridCells(enabled)}
      onActivate={noop}
      {...props}
    />
  );
}

const PALETTE_ITEMS = [
  { key: 'wall', label: 'Wall', tone: 'occupied' as const },
  { key: 'floor', label: 'Floor', tone: 'open' as const },
];

function palette(): JSX.Element {
  return (
    <CellGridPalette
      label="Tool"
      selected="wall"
      items={PALETTE_ITEMS}
      onSelect={noop}
    />
  );
}

function wordCells(
  state: WordTileBoardCell['state']
): readonly WordTileBoardCell[] {
  return [
    {
      id: 'a1',
      letter: state === 'empty' ? '' : 'S',
      points: state === 'empty' ? null : 1,
      square: null,
      state,
      label: `Square a1, ${state}`,
      enabled: true,
    },
  ];
}

function wordBoard(
  state: WordTileBoardCell['state'],
  purpose: 'placement' | 'locator' = 'placement',
  canActivate?: (id: string) => boolean
): JSX.Element {
  return (
    <WordTileBoard
      label="Words"
      testId="words"
      columnLabels={['a']}
      rowLabels={['1']}
      cells={wordCells(state)}
      squareText={(square) => square}
      purpose={purpose}
      canActivate={canActivate}
      onActivate={noop}
    />
  );
}

function rack(selected: boolean, enabled = true): JSX.Element {
  return (
    <TileRack
      label="Rack"
      testId="rack"
      tiles={[
        {
          id: '0',
          letter: 'S',
          points: 1,
          selected,
          placed: false,
          label: 'S, 1 point',
          enabled,
        },
      ]}
      onActivate={noop}
    />
  );
}

function discBoard(): JSX.Element {
  return (
    <DiscDropBoard
      cells={[0, 0, 0, 0]}
      columns={2}
      rows={2}
      active={1}
      winning={[]}
      interactive
      label="Drop board"
      testId="drop"
      columnTestId={(column) => `drop-column-${column}`}
      cellLabel={(column, row) => `Column ${column + 1}, row ${row + 1}`}
      columnLabel={(column) => `Column ${column + 1}`}
      onDrop={noop}
      inspection={{
        enlarge: 'Enlarge board',
        fit: 'Fit board',
        guidance: 'Pan the board',
        columnLabel: (column) => `Column ${column + 1}`,
      }}
    />
  );
}

function regions(): JSX.Element {
  return (
    <BattleshipRegionOverview
      overview={<span>Whole board</span>}
      region={0}
      regions={['Top left', 'Top right']}
      onRegion={noop}
      testId="regions"
      label="Regions"
    />
  );
}

function pad(): JSX.Element {
  return (
    <DirectionPad
      labels={{ up: 'Up', right: 'Right', down: 'Down', left: 'Left' }}
      disabled={false}
      testId="pad"
      onDirection={noop}
    />
  );
}

function tileBoard(): JSX.Element {
  return (
    <TileBoard
      label="Warehouse"
      testId="warehouse"
      columns={1}
      rows={1}
      tiles={[{ terrain: 'open', marked: false, label: 'Floor' }]}
      pieces={[]}
      onDirection={noop}
      onTile={noop}
    />
  );
}

const STAGING: readonly Scenario[] = [
  {
    name: 'taking up a rack tile',
    ui: () => rack(false),
    act: press('S, 1 point'),
    cues: ['choose'],
  },
  {
    name: 'putting a selected rack tile down',
    ui: () => rack(true),
    act: press('S, 1 point'),
    cues: ['cancel'],
  },
  {
    name: 'pressing a rack tile that cannot be moved',
    ui: () => rack(false, false),
    act: press('S, 1 point'),
    cues: [],
  },
  {
    name: 'a selected tile set on an empty square',
    ui: () => wordBoard('empty'),
    act: press(/empty/),
    cues: ['pick'],
  },
  {
    name: 'a press on a square the game says changes nothing',
    ui: () => wordBoard('empty', 'placement', () => false),
    act: press(/empty/),
    cues: [],
  },
  {
    name: 'a tentative tile taken back off a square',
    ui: () => wordBoard('tentative'),
    act: press(/tentative/),
    cues: ['cancel'],
  },
  {
    name: 'a square chosen in the whole-board locator',
    ui: () => wordBoard('empty', 'locator'),
    act: press(/empty/),
    cues: [],
  },
  {
    name: 'selecting a rack tile, placing it, then taking it back',
    ui: () => <WordTileBoardExample />,
    act: inOrder(
      press('S, 1 point'),
      press('e3, empty'),
      press('S 1, e3, tentative')
    ),
    cues: ['choose', 'pick', 'cancel'],
  },
  {
    name: 'a grid cell pressed with no cue named',
    ui: () => grid({}),
    act: press('Square a1'),
    cues: ['choose'],
  },
  {
    name: 'a grid cell that names the cue of its own staging',
    ui: () => grid({ cue: 'pick' }),
    act: press('Square a1'),
    cues: ['pick'],
  },
  {
    name: 'a grid cell that cannot be pressed',
    ui: () => grid({}, false),
    act: press('Square a1'),
    cues: [],
  },
  {
    name: 'choosing another tool in a palette',
    ui: palette,
    act: pressRadio('Floor'),
    cues: ['choose'],
  },
  {
    name: 'choosing the tool already held',
    ui: palette,
    act: pressRadio('Wall'),
    cues: [],
  },
  {
    name: 'a hand card chosen to pass, then taken back',
    ui: () => <CardTableExample />,
    act: inOrder(
      pressTestId('example-card-QS'),
      pressTestId('example-card-QS')
    ),
    cues: ['choose', 'cancel'],
  },
  {
    name: 'a hand card the rules refuse',
    ui: () => <CardTableExample />,
    act: pressTestId('example-play-card-9D'),
    cues: ['warning'],
  },
  {
    name: 'the magnifier of the disc board',
    ui: discBoard,
    act: press('Enlarge board'),
    cues: ['tick'],
  },
  {
    name: 'a region of the battleship board chosen',
    ui: regions,
    act: press('Top right'),
    cues: ['choose'],
  },
  {
    name: 'a puzzle opened from its pack',
    ui: () => <PuzzleGrid label="Puzzles" tiles={sequenceTiles(3, 1, noop)} />,
    act: pressTestId('example-puzzle-2'),
    cues: ['forward'],
  },
];

const COMMITTING: readonly Scenario[] = [
  {
    name: 'a grid cell whose press commits a move',
    ui: () => grid({ cue: 'none' }),
    act: press('Square a1'),
    cues: [],
  },
  {
    name: 'a card played at once',
    ui: () => <CardTableExample />,
    act: pressTestId('example-play-card-QS'),
    cues: [],
  },
  {
    name: 'a disc dropped in a column',
    ui: discBoard,
    act: press('Column 1'),
    cues: [],
  },
  {
    name: 'a direction pad pressed and released',
    ui: pad,
    act: inOrder(
      () => fireEvent.pointerDown(screen.getByTestId('pad-up')),
      () => fireEvent.pointerUp(screen.getByTestId('pad-up')),
      () => fireEvent.click(screen.getByTestId('pad-up'))
    ),
    cues: [],
  },
  {
    name: 'a tile board steered with a key',
    ui: tileBoard,
    act: () =>
      fireEvent.keyDown(screen.getByTestId('warehouse'), { key: 'ArrowUp' }),
    cues: [],
  },
];

const SCENARIOS: readonly Scenario[] = [...STAGING, ...COMMITTING];

function recordingPort(): {
  readonly cues: UiCue[];
  readonly port: (cue: UiCue) => void;
} {
  const cues: UiCue[] = [];
  return { cues, port: (cue) => cues.push(cue) };
}

describe('a board sounds what a person stages and leaves the committed move to the game', () => {
  for (const scenario of SCENARIOS) {
    test(`${scenario.name} plays ${scenario.cues.join(', ') || 'nothing'}`, () => {
      const heard = recordingPort();
      renderUi(() => (
        <UiCueProvider value={heard.port}>{scenario.ui()}</UiCueProvider>
      ));
      flush();
      scenario.act();
      flush();
      expect(heard.cues).toEqual([...scenario.cues]);
    });

    test(`${scenario.name} stays silent and working without a sound theme`, () => {
      renderUi(scenario.ui);
      flush();
      expect(() => {
        scenario.act();
        flush();
      }).not.toThrow();
    });
  }

  test('a rack tile dragged onto an empty square plays pick as it is set down', () => {
    const square = () => document.querySelector('[data-cell="a1"]');
    const { placed, heard } = dragRackTile(square);
    expect(placed).toEqual(['0@a1']);
    expect(heard).toEqual(['pick']);
  });

  test('a rack tile let go over no square returns to the rack with cancel', () => {
    const { placed, heard } = dragRackTile(() => null);
    expect(placed).toEqual([]);
    expect(heard).toEqual(['cancel']);
  });

  test('the scenarios stage with every cue a board uses and commit with none', () => {
    const staged = new Set(STAGING.flatMap((scenario) => scenario.cues));
    for (const cue of [
      'choose',
      'cancel',
      'pick',
      'tick',
      'warning',
      'forward',
    ] satisfies UiCue[])
      expect(staged.has(cue)).toBe(true);
    expect(COMMITTING.flatMap((scenario) => scenario.cues)).toEqual([]);
  });
});

test('dropping on another rack letter swaps once with a choose cue', () => {
  const target = () => document.querySelector('[data-rack-tile="1"]');
  const { placed, heard } = dragRackTile(target);
  expect(placed).toEqual(['0<->1']);
  expect(heard).toEqual(['choose']);
  expect(document.querySelector('[data-drop-target]')).toBeNull();
  expect(document.querySelector('[data-lifted]')).toBeNull();
});
