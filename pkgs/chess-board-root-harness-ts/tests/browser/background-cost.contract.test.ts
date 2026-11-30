import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openBrowserExample } from './browser-fixture';

let browser: Awaited<ReturnType<typeof openBrowserExample>>;
beforeAll(async () => {
  browser = await openBrowserExample();
}, 60_000);
afterAll(() => browser.close());

// Temporary diagnostic: which part of the board background costs the most to
// redraw on resize. Variants override the background's computed style inline.
const VARIANTS = `{
  shipped: () => ({}),
  noWillChange: () => ({willChange:'auto'}),
  noShadow: () => ({boxShadow:'none'}),
  noOuterBlur: (cs) => ({boxShadow: layers(cs.boxShadow).filter(l => l.includes('inset') || blur(l) === 0).join(', ')}),
  noInset: (cs) => ({boxShadow: layers(cs.boxShadow).filter(l => !l.includes('inset')).join(', ')}),
  noGradients: () => ({backgroundImage:'none'}),
  noConic: (cs) => ({backgroundImage: layers(cs.backgroundImage).filter(l => !l.includes('conic')).join(', ')}),
}`;

const HELPERS = `
  const layers = value => { const out=[]; let depth=0, start=0;
    for (let i=0;i<value.length;i++) { const c=value[i];
      if (c==='(') depth++; else if (c===')') depth--;
      else if (c===',' && depth===0) { out.push(value.slice(start,i).trim()); start=i+1; } }
    out.push(value.slice(start).trim()); return out.filter(Boolean); };
  const blur = layer => { const px=[...layer.replace(/rgba?\\([^)]*\\)/g,'').matchAll(/(-?[\\d.]+)px/g)].map(m=>Number(m[1])); return px[2] ?? 0; };
  let found;
  const background = () => found ??= [...document.querySelector('[data-testid="browser-board"]').querySelectorAll('*')]
    .find(el => getComputedStyle(el).backgroundImage.includes('conic'));
  const apply = (name) => {
    const el = background(); el.removeAttribute('style');
    const patch = variants[name](getComputedStyle(el));
    Object.assign(el.style, patch); return patch;
  };`;

test('diagnostic: background redraw cost per resize, by variant', async () => {
  const result = await browser.view.evaluate<{
    patches: Record<string, unknown>;
    times: Record<string, number[]>;
  }>(`(async () => {
    const api = window.boardExample;
    const variants = ${VARIANTS};
    ${HELPERS}
    api.reset({size:undefined, interactive:false, showCoordinates:false});
    const patches = {}, times = {};
    for (const name of Object.keys(variants)) { patches[name] = apply(name); times[name] = []; }
    const steps = [[319.5,1],[640,1],[1280,1],[2560,2],[8192,1],[16384,4],[960,1.25],[480,3]];
    for (let round=0; round<6; round++) for (const name of Object.keys(variants)) {
      apply(name);
      api.parent(200, 1); await api.paint(); await api.paint();
      for (const [width, scale] of steps) {
        const start = api.now();
        api.parent(width, scale);
        await api.paint(); await api.paint();
        times[name].push(api.now() - start);
      }
    }
    return {patches, times};
  })()`);
  const summary = Object.fromEntries(
    Object.entries(result.times).map(([name, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const at = (q: number) => sorted[Math.floor(sorted.length * q)] ?? 0;
      return [
        name,
        {
          n: values.length,
          median: at(0.5),
          p90: at(0.9),
          max: sorted.at(-1),
          total: values.reduce((a, b) => a + b, 0),
        },
      ];
    })
  );
  console.log(
    'BACKGROUND_COST',
    JSON.stringify({ summary, patches: result.patches })
  );
  expect(Object.keys(summary).length).toBeGreaterThan(0);
}, 600_000);

test('diagnostic: which variants paint the shipped pixels', async () => {
  const shot = async (name: string, width: number) => {
    await browser.view.evaluate(`(async () => {
      const api = window.boardExample;
      const variants = ${VARIANTS};
      ${HELPERS}
      api.reset({size:undefined, interactive:false, showCoordinates:false});
      api.parent(${width}, 1);
      await api.paint();
      apply(${JSON.stringify(name)});
      await api.paint(); await api.paint();
    })()`);
    return new Bun.Image(await browser.view.screenshot())
      .png({ compressionLevel: 0 })
      .buffer();
  };
  const same: Record<string, boolean> = {};
  for (const width of [319.5, 640]) {
    const shipped = await shot('shipped', width);
    for (const name of [
      'shipped',
      'noWillChange',
      'noShadow',
      'noOuterBlur',
      'noInset',
      'noGradients',
      'noConic',
    ])
      same[`${name}@${width}`] = (await shot(name, width)).equals(shipped);
  }
  console.log('BACKGROUND_PIXELS', JSON.stringify(same));
  expect(same['shipped@319.5']).toBe(true);
}, 300_000);
