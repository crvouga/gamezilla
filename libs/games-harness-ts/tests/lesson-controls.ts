import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';

type Action = (ui: Driver) => Promise<void>;
const tap =
  (id: string): Action =>
  (ui) =>
    ui.get(id).tap();
const board = (id: string): Action => tap(`practice-board-${id}`);
const sequence =
  (...actions: readonly Action[]): Action =>
  async (ui) => {
    for (const action of actions) await action(ui);
  };

function chess(from: string, to: string): Action {
  return async (ui) => {
    await ui.get(`practice-board-square-${from}`).key('enter');
    await ui.get(`practice-board-square-${to}`).key('enter');
  };
}

export async function previewWallWithKeyboard(ui: Driver) {
  await ui.get('practice-board-coordinates').key('enter');
  await ui.get('practice-board-mode-h').key('enter');
  await ui.get('practice-board-action-d6h').key('enter');
}

async function placeWall(ui: Driver) {
  await previewWallWithKeyboard(ui);
  await ui.get('practice-board-wall-commit').key('enter');
}

async function placeVerticalWall(ui: Driver) {
  await ui.get('practice-board-coordinates').key('enter');
  await ui.get('practice-board-mode-v').key('enter');
  await ui.get('practice-board-action-e7v').key('enter');
  await ui.get('practice-board-wall-commit').key('enter');
}

function routePlan(line: string): Action {
  return sequence(
    ...line
      .split(' ')
      .map((move) =>
        move.length === 2
          ? board('action-' + move)
          : sequence(
              board('coordinates'),
              board('mode-' + move[2]),
              board('action-' + move),
              board('wall-commit')
            )
      )
  );
}

function shot(cell: string): Action {
  return async (ui) => {
    const target = ui.get(`practice-board-target-${cell}`);
    await target.wait('enabled');
    await target.key('enter');
    const lock = ui.get('practice-board-lock-on');
    await lock.wait('visible');
    await lock.wait('hidden');
  };
}

function nlCell(ui: Driver, n: number) {
  return ui.get(`numberlink-board-cell-${n}`);
}

function nlKeys(
  start: number,
  ...steps: readonly (readonly ['arrowLeft' | 'letterC' | 'letterZ', number])[]
): Action {
  return async (ui) => {
    let current = start;
    await nlCell(ui, current).key('enter');
    for (const [key, destination] of steps) {
      await nlCell(ui, current).key(key);
      current = destination;
    }
    await nlCell(ui, current).key('enter');
  };
}

function nlPath(
  width: number,
  coords: readonly (readonly [number, number])[]
): Action {
  return async (ui) => {
    const index = (x: number, y: number) => y * width + x;
    const first = coords[0];
    if (!first) return;
    let [cx, cy] = first;
    await nlCell(ui, index(cx, cy)).key('enter');
    for (let i = 1; i < coords.length; i++) {
      const next = coords[i];
      if (!next) continue;
      const [nx, ny] = next;
      const dir =
        nx > cx
          ? 'arrowRight'
          : nx < cx
            ? 'arrowLeft'
            : ny > cy
              ? 'arrowDown'
              : 'arrowUp';
      await nlCell(ui, index(cx, cy)).key(dir);
      cx = nx;
      cy = ny;
    }
    await nlCell(ui, index(cx, cy)).key('enter');
  };
}

function word(
  tiles: readonly (
    | readonly [number, string]
    | readonly [number, string, string]
  )[]
): Action {
  return async (ui) => {
    for (const entry of tiles) {
      const [tile, cell, blankLetter] = entry;
      await ui.get(`word-tiles-puzzle-rack-${tile}`).tap();
      await ui.get(`word-tiles-puzzle-cell-${cell}`).tap();
      if (blankLetter !== undefined) {
        await ui.get(`word-tiles-puzzle-blank-${blankLetter}`).tap();
      }
    }
    await ui.get('word-tiles-puzzle-submit').wait('enabled');
    await ui.get('word-tiles-puzzle-submit').tap();
  };
}

const playCat = word([
  [11, 'g8'],
  [0, 'h8'],
  [80, 'i8'],
]);
const extendCats = word([[76, 'j8']]);

const words: readonly Action[] = [
  playCat,
  extendCats,
  word([
    [97, 'f8'],
    [59, 'g8'],
    [60, 'h8'],
  ]),
  word([[98, 'k8', 'D']]),
  word([
    [0, 'g9'],
    [67, 'g10'],
    [17, 'g11'],
  ]),
  word([
    [70, 'd8'],
    [17, 'e8'],
    [80, 'f8'],
    [0, 'g8'],
    [36, 'h8'],
    [53, 'i8'],
    [76, 'j8'],
  ]),
  sequence(
    playCat,
    word([
      [59, 'i9'],
      [17, 'i10'],
    ]),
    extendCats
  ),
];

const ride: readonly Action[] = [
  board('arena-steer-0-up'),
  board('arena-steer-0-right'),
  board('arena-steer-0-down'),
  sequence(board('arena-steer-0-down'), board('arena-steer-0-right')),
];

const sokobanKey: Record<
  string,
  'arrowUp' | 'arrowDown' | 'arrowLeft' | 'arrowRight'
> = {
  u: 'arrowUp',
  d: 'arrowDown',
  l: 'arrowLeft',
  r: 'arrowRight',
};

function sokobanMoves(moves: readonly string[]): Action {
  return async (ui) => {
    for (const move of moves) {
      const key = sokobanKey[move];
      if (!key) throw new Error(`Unknown sokoban move: ${move}`);
      await ui.get('sokoban-board').key(key);
    }
  };
}

export const practiceControls: Readonly<Record<string, readonly Action[]>> = {
  chess: [
    chess('e2', 'e4'),
    chess('e4', 'd5'),
    chess('g1', 'f3'),
    chess('f1', 'c4'),
    chess('e1', 'g1'),
    chess('f1', 'e1'),
    chess('g2', 'g3'),
    chess('h5', 'f7'),
    sequence(chess('g5', 'f7'), chess('f7', 'h8')),
    chess('e5', 'd6'),
  ],
  'connect-four': [
    board('column-4'),
    board('column-4'),
    board('column-4'),
    board('column-4'),
    sequence(board('column-5'), board('column-7')),
    sequence(board('column-4'), board('column-5')),
    sequence(board('column-5'), board('column-4')),
    sequence(board('column-3'), board('column-2'), board('column-4')),
    sequence(board('column-4'), board('column-7'), board('column-7')),
  ],
  battleship: [
    shot('f10'),
    shot('g10'),
    shot('g6'),
    sequence(shot('g6'), shot('h6')),
    shot('i4'),
  ],
  hearts: [
    board('card-2C'),
    board('card-4C'),
    board('card-3D'),
    board('card-QS'),
    board('card-4D'),
    board('card-5H'),
    sequence(board('card-AH'), board('card-8H')),
  ],
  quoridor: [
    board('action-e2'),
    placeWall,
    board('action-e9'),
    board('action-e7'),
    board('action-f6'),
    placeVerticalWall,
    routePlan('e5h'),
    routePlan('e1h d8 d9'),
    routePlan('e2 e3 e4 d1h e6 e7 e8 e9'),
  ],
  'quoridor-hill': [
    board('action-e2'),
    placeWall,
    board('action-e5'),
    board('action-d4'),
    board('action-e3'),
    placeVerticalWall,
    routePlan('e5h'),
    routePlan('d5v e4 e5'),
    routePlan('e2 e3 d3 d4 e5'),
  ],
  sokoban: [
    sokobanMoves(['r']),
    sokobanMoves(['r']),
    sokobanMoves(['r', 'd', 'l', 'd', 'r', 'r', 'r']),
    sokobanMoves(['u', 'l', 'd', 'l', 'u', 'r', 'u', 'r']),
    sokobanMoves([
      'l',
      'd',
      'l',
      'u',
      'r',
      'r',
      'r',
      'u',
      'u',
      'l',
      'l',
      'd',
      'd',
      'r',
      'd',
      'l',
    ]),
  ],
  numberlink: [
    nlPath(3, [
      [0, 0],
      [1, 0],
      [2, 0],
    ]),
    nlPath(3, [
      [0, 1],
      [1, 1],
      [2, 1],
    ]),
    sequence(
      nlPath(3, [
        [0, 0],
        [1, 0],
        [2, 0],
        [2, 1],
        [2, 2],
      ]),
      nlPath(3, [
        [0, 1],
        [0, 2],
        [1, 2],
        [1, 1],
      ])
    ),
    sequence(
      nlPath(3, [
        [0, 2],
        [0, 1],
        [0, 0],
        [1, 0],
        [2, 0],
        [2, 1],
        [2, 2],
      ]),
      nlPath(3, [
        [1, 1],
        [1, 2],
      ])
    ),
    sequence(
      nlPath(4, [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
      ]),
      nlPath(4, [
        [0, 1],
        [1, 1],
        [1, 2],
        [0, 2],
      ]),
      nlPath(4, [
        [2, 1],
        [3, 1],
        [3, 2],
        [2, 2],
      ])
    ),
    sequence(
      nlPath(4, [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
        [2, 0],
        [2, 1],
        [3, 1],
        [3, 0],
      ]),
      nlPath(4, [
        [0, 2],
        [1, 2],
        [2, 2],
        [3, 2],
      ])
    ),
    sequence(
      nlPath(3, [
        [1, 0],
        [1, 1],
        [1, 2],
      ]),
      nlPath(3, [
        [0, 1],
        [1, 1],
        [2, 1],
      ])
    ),
    sequence(
      nlKeys(
        3,
        ['arrowLeft', 2],
        ['arrowLeft', 10],
        ['arrowLeft', 9],
        ['arrowLeft', 8]
      ),
      nlPath(4, [
        [0, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
        [3, 2],
      ])
    ),
    sequence(
      nlKeys(1, ['letterC', 4], ['letterC', 8]),
      nlKeys(2, ['letterZ', 4], ['letterZ', 7]),
      nlPath(3, [
        [0, 1],
        [1, 1],
        [2, 1],
      ])
    ),
  ],
  pong: [
    (ui) => ui.get('practice-board').key('arrowUp'),
    (ui) => ui.get('practice-board').key('arrowDown'),
    (ui) => ui.get('practice-board').key('arrowDown'),
    (ui) => ui.get('practice-board').key('arrowUp'),
    (ui) => ui.get('practice-board').key('arrowUp'),
  ],
  'word-tiles': words,
  'word-tiles-3': words,
  'word-tiles-4': words,
  'light-cycles': ride,
  'light-cycles-3': ride,
  'light-cycles-4': ride,
};
