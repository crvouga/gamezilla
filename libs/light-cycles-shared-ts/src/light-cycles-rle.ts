import { present } from '@pkgs/assert-root-shared-ts/present';

const CELL_TOKENS: Readonly<Record<string, string>> = {
  '.': '.',
  '0': 'a',
  '1': 'b',
  '2': 'c',
  '3': 'd',
};
const TOKEN_CELLS: Readonly<Record<string, string>> = {
  '.': '.',
  a: '0',
  b: '1',
  c: '2',
  d: '3',
};

const TRAIL_RUN = /([\s\S])\1*/g;
const TRAIL_TOKEN = /([0-9]+)?([.a-d])/g;

function encodeRun(run: RegExpMatchArray): string {
  const cell = present(run[1], 'run[1]');
  const token = CELL_TOKENS[cell];
  if (token === undefined) throw new Error('unknown Light Cycles trail cell');
  const length = run[0].length;
  return length === 1 ? token : `${length}${token}`;
}

export function encodeTrailRuns(trails: string): string {
  return [...trails.matchAll(TRAIL_RUN)].map(encodeRun).join('');
}

type TrailRun = { readonly count: number; readonly cell: string };

function trailRunOf(token: RegExpMatchArray): TrailRun | null {
  const cell = present(
    TOKEN_CELLS[present(token[2], 'token[2]')],
    'TOKEN_CELLS[token[2]]'
  );
  const digits = token[1];
  if (digits === undefined) return { count: 1, cell };
  const count = Number(digits);
  return count < 2 || digits.startsWith('0') ? null : { count, cell };
}

export function decodeTrailRuns(encoded: string, cells: number): string | null {
  const tokens = [...encoded.matchAll(TRAIL_TOKEN)];
  if (tokens.map((token) => token[0]).join('') !== encoded) return null;
  const runs: string[] = [];
  let total = 0;
  let previous = '';
  for (const token of tokens) {
    const run = trailRunOf(token);
    if (run === null || run.cell === previous) return null;
    total += run.count;
    if (total > cells) return null;
    runs.push(run.cell.repeat(run.count));
    previous = run.cell;
  }
  return total === cells ? runs.join('') : null;
}
