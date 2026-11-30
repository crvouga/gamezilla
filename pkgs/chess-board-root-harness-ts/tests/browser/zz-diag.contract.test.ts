// TEMPORARY DIAGNOSTIC — never merged.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { CAPTURE } from '@pkgs/chess-board-root-harness-ts/positions';
import { openBrowserExample } from './browser-fixture';
import { geometryRead } from './geometry-read';

let browser: Awaited<ReturnType<typeof openBrowserExample>>;
beforeAll(async () => {
  browser = await openBrowserExample();
}, 60_000);
afterAll(() => browser.close());

const BG = '[class*="_background_"]';
const VARIANTS: Record<string, string> = {
  shipped: '',
  noBackground: `${BG}{display:none!important}`,
  noShadow: `${BG}{box-shadow:none!important}`,
  conicOnly: `${BG}{background-image:repeating-conic-gradient(var(--chess-sq-dark) 0% 25%,var(--chess-sq-light) 0% 50%)!important;background-size:25% 25%!important}`,
  noConic: `${BG}{background-image:linear-gradient(135deg,var(--ui-color-highlight),transparent 46%,var(--ui-color-on-tint-scrim)),repeating-linear-gradient(92deg,transparent 0 12px,var(--ui-color-highlight-faint) 12px 13px,transparent 13px 28px)!important;background-size:100% 100%,25% 100%!important}`,
  grainUntiled: `${BG}{background-size:100% 100%,100% 100%,25% 25%!important}`,
  noGrain: `${BG}{background-image:linear-gradient(135deg,var(--ui-color-highlight),transparent 46%,var(--ui-color-on-tint-scrim)),repeating-conic-gradient(var(--chess-sq-dark) 0% 25%,var(--chess-sq-light) 0% 50%)!important;background-size:100% 100%,25% 25%!important}`,
  noLayer: `${BG}{will-change:auto!important}`,
};
const WIDTHS = [16384, 9389.1, 2106.9, 640.3, 18.9, 12000.5];

function resizeScript(scale: number) {
  return `(async () => {
    const api = window.boardExample;
    const out = [];
    api.reset({size:undefined, interactive:false, orientation:"black"});
    for (const width of ${JSON.stringify(WIDTHS)}) {
      const t0 = api.now();
      api.parent(width, ${scale});
      await api.paint();
      const t1 = api.now();
      ${geometryRead};
      const t2 = api.now();
      await api.paint();
      out.push([Math.round(t1-t0), Math.round(t2-t1), Math.round(api.now()-t2)]);
    }
    api.parent(640, 1);
    return out;
  })()`;
}
function captureScript(width: number) {
  return `(async () => {
    const api = window.boardExample;
    let notMoved = 0; const painted = [];
    const center = e => { const r = e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; };
    for (let press = 0; press < 30; press++) {
      api.reset({fen:${JSON.stringify(CAPTURE)},size:${width},orientation:press%2?"black":"white",showCoordinates:false});
      await api.paint();
      const board = document.querySelector('[data-testid="browser-board"]');
      const from = center(board.querySelector('[data-square="e4"]'));
      const to = center(board.querySelector('[data-square="d5"]'));
      const start = api.now();
      api.tapAt(from.x, from.y); api.tapAt(to.x, to.y);
      await api.paint(); await api.paint();
      const a = center(board.querySelector('[data-piece="wp"][data-piece-square="d5"]'));
      painted.push(Math.round(api.now()-start));
      if (!(Math.hypot(a.x-to.x,a.y-to.y) < Math.hypot(from.x-to.x,from.y-to.y))) notMoved++;
    }
    painted.sort((a,b)=>a-b);
    return {notMoved, p50: painted[15], p90: painted[27], max: painted[29]};
  })()`;
}
const report: Record<string, unknown> = {};
test('diag cost', async () => {
  for (const [name, css] of Object.entries(VARIANTS)) {
    await browser.view.evaluate(
      `(() => { let s = document.getElementById('diag-style'); if (!s) { s = document.createElement('style'); s.id = 'diag-style'; document.head.append(s); } s.textContent = ${JSON.stringify(css)}; })()`
    );
    const r: Record<string, unknown> = {};
    for (const scale of [1, 4]) {
      const t0 = Date.now();
      r[`resize${scale}`] = await browser.view.evaluate(resizeScript(scale));
      r[`resize${scale}Total`] = Date.now() - t0;
    }
    r['capture640'] = await browser.view.evaluate(captureScript(640));
    r['capture196'] = await browser.view.evaluate(captureScript(196));
    report[name] = r;
    console.log(`DIAG ${name} ${JSON.stringify(r)}`);
  }
  expect(JSON.stringify(report)).toBe('diagnostic');
}, 600_000);
