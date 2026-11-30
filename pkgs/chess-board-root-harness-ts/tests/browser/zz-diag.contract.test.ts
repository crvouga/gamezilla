// TEMPORARY DIAGNOSTIC — never merged.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { inflateSync } from 'node:zlib';
import { openBrowserExample } from './browser-fixture';

let browser: Awaited<ReturnType<typeof openBrowserExample>>;
beforeAll(async () => {
  browser = await openBrowserExample();
}, 60_000);
afterAll(() => browser.close());

async function act(script: string) {
  await browser.view.evaluate(
    `(() => { ${script}; return window.boardExample.paint(); })()`
  );
}
type Raw = { w: number; h: number; px: Uint8Array };
function decode(png: Buffer): Raw {
  let o = 8;
  let w = 0;
  let h = 0;
  let ct = 0;
  const idat: Buffer[] = [];
  while (o < png.length) {
    const len = png.readUInt32BE(o);
    const type = png.toString('ascii', o + 4, o + 8);
    const data = png.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      ct = data[9] ?? 0;
    }
    if (type === 'IDAT') idat.push(data);
    o += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(w * h * 4);
  const stride = w * bpp;
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)] ?? 0;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x] ?? 0;
      const a = x >= bpp ? (cur[x - bpp] ?? 0) : 0;
      const b = prev[x] ?? 0;
      const c = x >= bpp ? (prev[x - bpp] ?? 0) : 0;
      let r = v;
      if (f === 1) r = v + a;
      else if (f === 2) r = v + b;
      else if (f === 3) r = v + ((a + b) >> 1);
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      cur[x] = r & 255;
    }
    for (let x = 0; x < w; x++)
      for (let k = 0; k < 4; k++)
        px[(y * w + x) * 4 + k] = k < bpp ? (cur[x * bpp + k] ?? 0) : 255;
    prev.set(cur);
  }
  return { w, h, px };
}
async function image(): Promise<Raw> {
  await act('document.querySelector("[data-testid=browser-board]").focus()');
  const png = await new Bun.Image(await browser.view.screenshot())
    .png({ compressionLevel: 0 })
    .buffer();
  return decode(Buffer.from(png));
}
function diff(a: Raw, b: Raw) {
  let n = 0;
  let max = 0;
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1;
  let y1 = -1;
  const hist: Record<number, number> = {};
  const samples: string[] = [];
  for (let i = 0; i < a.px.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 4; k++)
      d = Math.max(d, Math.abs((a.px[i + k] ?? 0) - (b.px[i + k] ?? 0)));
    if (d === 0) continue;
    n++;
    max = Math.max(max, d);
    hist[d] = (hist[d] ?? 0) + 1;
    const p = i / 4;
    const x = p % a.w;
    const y = Math.floor(p / a.w);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
    if (samples.length < 12 && n % 37 === 1)
      samples.push(
        `${x},${y}:${[...a.px.subarray(i, i + 4)]}/${[...b.px.subarray(i, i + 4)]}`
      );
  }
  return { size: [a.w, a.h, b.w, b.h], n, max, box: [x0, y0, x1, y1], hist, samples };
}
const BG = `[...document.querySelectorAll('[data-testid=browser-board] *')].find(e => getComputedStyle(e).backgroundImage.includes('conic'))`;
const report: Record<string, unknown> = {};

async function roundTrip(name: string, setup: string) {
  await act('window.boardExample.reset({size: 319.5, showCoordinates: false})');
  await act(setup);
  const html0 = await browser.view.evaluate<string>(
    'document.querySelector("[data-testid=browser-board]").outerHTML'
  );
  const a = await image();
  await act('window.boardExample.configure({orientation: "black"})');
  await image();
  await act('window.boardExample.configure({orientation: "white"})');
  const b = await image();
  const html1 = await browser.view.evaluate<string>(
    'document.querySelector("[data-testid=browser-board]").outerHTML'
  );
  await act(
    `const r = document.querySelector("[data-testid=browser-board]"); r.style.visibility = "hidden"`
  );
  await act(
    `const r = document.querySelector("[data-testid=browser-board]"); r.style.visibility = ""`
  );
  const c = await image();
  report[name] = {
    htmlEqual: html0 === html1,
    htmlLen: [html0.length, html1.length],
    roundTrip: diff(a, b),
    afterFullRepaint: diff(a, c),
  };
}

test('diag raster', async () => {
  report['bg'] = await browser.view.evaluate<string>(
    `(() => { const e = ${BG}; if (!e) return 'none'; const s = getComputedStyle(e); return [s.backgroundImage, s.backgroundSize, s.boxShadow, s.willChange, e.className].join(' | '); })()`
  );
  await roundTrip('shipped', '');
  await roundTrip('noBackground', `${BG}.style.display = "none"`);
  await roundTrip(
    'conicOnly',
    `const e = ${BG}; e.style.backgroundImage = getComputedStyle(e).backgroundImage.split(/,\\s*(?=repeating-conic)/).pop(); e.style.backgroundSize = "25% 25%"`
  );
  await roundTrip('noShadow', `${BG}.style.boxShadow = "none"`);
  await roundTrip('bgLayer', `${BG}.style.willChange = "transform"`);
  console.log(`DIAG ${JSON.stringify(report)}`);
  expect(JSON.stringify(report)).toBe('diagnostic');
}, 120_000);
