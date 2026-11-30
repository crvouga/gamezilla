import { afterAll, beforeAll, expect, test } from 'bun:test';
import { CAPTURE } from '@pkgs/chess-board-root-harness-ts/positions';
import { BOARD_PERF_BUDGETS } from '@pkgs/chess-board-root-shared-ts/chess-board-bench';
import { Chess } from 'chess.js';
import { openBrowserExample } from './browser-fixture';

let browser: Awaited<ReturnType<typeof openBrowserExample>>;
beforeAll(async () => {
  browser = await openBrowserExample();
}, 60_000);
afterAll(() => browser.close());

type InputTiming = {
  readonly width: number;
  readonly orientation: string;
  readonly scripting: number;
  readonly painted: number;
  readonly approachedTarget: boolean;
  readonly pieces: number;
  readonly fen: string;
};

test('the public benchmark can scrub 200 plies and mount twenty boards without emitting audio', async () => {
  // regression: chessboard-benchmark-sound
  const sounds = await browser.view.evaluate<readonly string[]>(`(async () => {
    const api=window.boardExample;
    api.benchmark();
    await api.paint();
    [...document.querySelectorAll('button')].find(el=>el.textContent==='Scrub 200 plies').click();
    api.advance(0);
    [...document.querySelectorAll('button')].find(el=>el.textContent==='Mount 20 boards').click();
    await api.paint();
    return api.sounds();
  })()`);
  expect(sounds).toEqual([]);
});

// Every board size and orientation is pressed 20 times, and all 120 presses
// are judged together at p95 (`ordered[Math.floor(n * 0.95)]`), as the
// Numberlink and Sokoban timing checks judge their inputs. A hosted runner
// shares its CPUs with other tasks, so a few presses land behind someone
// else's work: single presses of 61.5ms, and a piece not yet moved after two
// frames, in Verify Nightly runs 46244331472, 46252269060, 46258365589 and
// 46268797242, with the board unchanged. Those are the first presses after a
// size or orientation change (two in a row in run 46336803580, one with its
// two frames 17.5ms apart), so the presses are pooled rather than judged per
// condition. p95 of 120 tolerates five slow presses; six fail.
const PRESSES_PER_CONDITION = 20;
const CONDITIONS = 6;

const p95Index = (count: number) => Math.floor(count * 0.95);

const p95 = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[p95Index(values.length)] ?? Infinity;

function pressCaptureScript(width: number, orientation: string) {
  return `(async () => {
    const api = window.boardExample;
    const samples = [];
    const center = element => {
      const rect = element.getBoundingClientRect();
      return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
    };
    for (let press = 0; press < ${PRESSES_PER_CONDITION}; press++) {
      api.reset({fen:${JSON.stringify(CAPTURE)},size:${width},orientation:${JSON.stringify(orientation)},showCoordinates:false});
      // A person can't press a board before it appears (owner decision on the
      // Verify Nightly gate, runs 46415080816 and 46410074732). One frame
      // callback runs before the mounted board is drawn; the second runs after
      // that frame painted it, so the press no longer pays for the first draw.
      await api.paint();
      await api.paint();
      const board = document.querySelector('[data-testid="browser-board"]');
      const from = center(board.querySelector('[data-square="e4"]'));
      const to = center(board.querySelector('[data-square="d5"]'));
      const start = api.now();
      api.tapAt(from.x, from.y);
      api.tapAt(to.x, to.y);
      const scripting = api.now()-start;
      await api.paint();
      await api.paint();
      const attacker = center(board.querySelector('[data-piece="wp"][data-piece-square="d5"]'));
      const painted = api.now()-start;
      const probe = JSON.parse(document.querySelector('[data-testid="browser-board-probe"]').textContent);
      samples.push({width:${width},orientation:${JSON.stringify(orientation)},scripting,painted,
        approachedTarget:Math.hypot(attacker.x-to.x,attacker.y-to.y) < Math.hypot(from.x-to.x,from.y-to.y),
        pieces:board.querySelectorAll('[data-piece-square]').length,fen:probe.fen});
    }
    return samples;
  })()`;
}

function expectCaptureResponse(
  samples: readonly InputTiming[],
  expectedFen: string
) {
  const evidence = JSON.stringify(samples);
  expect(samples).toHaveLength(PRESSES_PER_CONDITION * CONDITIONS);
  for (const sample of samples) {
    expect(sample.fen).toBe(expectedFen);
    expect(sample.pieces).toBe(31);
  }
  // Moving toward the target within two frames is judged like the timings:
  // only the presses beyond p95 may not have started moving yet.
  const notMoved = samples.filter((sample) => !sample.approachedTarget);
  expect(notMoved.length, evidence).toBeLessThanOrEqual(
    samples.length - 1 - p95Index(samples.length)
  );
  expect(p95(samples.map((s) => s.scripting)), evidence).toBeLessThan(
    BOARD_PERF_BUDGETS.longTaskMs
  );
  expect(p95(samples.map((s) => s.painted)), evidence).toBeLessThan(
    BOARD_PERF_BUDGETS.inpMs
  );
}

test('capture input and its first visible response meet the existing 50ms budget', async () => {
  // regression: chessboard-capture-response-probe-work
  // regression: chess-piece-shadow-delays-slide
  const expected = new Chess(CAPTURE);
  expected.move({ from: 'e4', to: 'd5' });
  const samples: InputTiming[] = [];
  for (const width of [196, 319.5, 640])
    for (const orientation of ['white', 'black'])
      samples.push(
        ...(await browser.view.evaluate<readonly InputTiming[]>(
          pressCaptureScript(width, orientation)
        ))
      );
  expectCaptureResponse(samples, expected.fen());
}, 60_000);

test('sustained legal positions, flips and resizes keep each work slice below 50ms', async () => {
  const game = new Chess();
  const positions = [game.fen()];
  for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'd3', 'Bc5']) {
    game.move(san);
    positions.push(game.fen());
  }
  const slices = await browser.view.evaluate<readonly number[]>(`(async () => {
    const api = window.boardExample;
    api.reset({size:undefined,interactive:false,showCoordinates:false});
    api.parent(640);
    await api.paint();
    const positions = ${JSON.stringify(positions)};
    const slices = [];
    for (let cycle=0;cycle<24;cycle++) for (const fen of positions) {
      const start = api.now();
      api.configure({fen,orientation:cycle%2 ? 'black':'white'});
      api.parent(319.5+(cycle%3)*160.25);
      // Force exactly one layout after each complete update, not per piece.
      document.querySelector('[data-testid="browser-board"]').getBoundingClientRect();
      slices.push(api.now()-start);
      await api.paint();
    }
    return slices;
  })()`);
  expect(slices).toHaveLength(216);
  expect(Math.max(...slices)).toBeLessThan(BOARD_PERF_BUDGETS.longTaskMs);
});

test('live capture frames progress monotonically without a 50ms frame gap', async () => {
  const frames = await browser.view.evaluate<
    readonly {
      gap: number;
      distance: number;
      pieces: number;
    }[]
  >(`(async () => {
    const api=window.boardExample;
    api.reset({fen:${JSON.stringify(CAPTURE)},size:319.5,showCoordinates:false});
    api.move('e4','d5');
    api.play();
    const center=el=>{const r=el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};};
    const target=center(document.querySelector('[data-square="d5"]'));
    const frames=[];
    let previous=api.now();
    for (let i=0;i<14;i++) {
      await api.paint();
      const now=api.now();
      const attacker=center(document.querySelector('[data-piece-square="d5"]'));
      frames.push({gap:now-previous,distance:Math.hypot(attacker.x-target.x,attacker.y-target.y),
        pieces:document.querySelectorAll('[data-piece-square]').length});
      previous=now;
    }
    api.advance(150);
    return frames;
  })()`);
  expect(frames).toHaveLength(14);
  expect(frames[0]?.distance).toBeGreaterThan(0);
  expect(frames.at(-1)?.distance).toBeLessThanOrEqual(1 / 32);
  for (const [index, frame] of frames.entries()) {
    expect(frame.pieces).toBe(31);
    expect(frame.gap).toBeLessThan(BOARD_PERF_BUDGETS.longTaskMs);
    if (index > 0)
      expect(frame.distance).toBeLessThanOrEqual(
        (frames[index - 1]?.distance ?? 0) + 1 / 32
      );
  }
});
