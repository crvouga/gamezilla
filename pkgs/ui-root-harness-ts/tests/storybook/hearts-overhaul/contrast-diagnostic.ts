import type { Page } from '@playwright/test';

export type ContrastFinding = {
  target: string;
  text: string;
  hitStack: string[];
  selfOnTop: boolean;
  foreground: string;
  background: string | null;
  ratio: number | null;
  required: number;
  undetermined: string | null;
};

type RawLayer = {
  description: string;
  backgroundImage: string;
  opacity: string;
  backgroundColor: string;
  isTarget: boolean;
};

type RawTarget =
  | { missing: true }
  | {
      missing: false;
      text: string;
      hitStack: string[];
      selfOnTop: boolean;
      color: string;
      fontSize: string;
      fontWeight: string;
      layers: RawLayer[];
    };

type Rgba = [number, number, number, number];

const WHITE: Rgba = [255, 255, 255, 1];
const MAX_ANCESTOR_DEPTH = 10_000;

// Runs in the page: it only reads computed geometry and styles, and leaves
// every colour and contrast calculation to the Node side.
function collectTarget(target: string): RawTarget {
  const describe = (el: Element) => {
    const style = getComputedStyle(el);
    const id = el.getAttribute('data-testid') ?? el.id;
    const classes = (el.getAttribute('class') ?? '')
      .split(/\s+/)
      .slice(0, 2)
      .join('.');
    return `${el.tagName.toLowerCase()}${id ? `#${id}` : ''}.${classes} pos=${style.position} z=${style.zIndex} op=${style.opacity} pe=${style.pointerEvents} bg=${style.backgroundColor}`;
  };
  const el = document.querySelector(target);
  if (!el) return { missing: true };
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const rect = el.getBoundingClientRect();
  const stack = document.elementsFromPoint(
    rect.left + rect.width / 2,
    rect.top + rect.height / 2
  );
  const top = stack[0];
  const layers: RawLayer[] = [];
  let node: Element | null = el;
  for (let depth = 0; node && depth < MAX_ANCESTOR_DEPTH; depth++) {
    const s = getComputedStyle(node);
    layers.push({
      description: describe(node),
      backgroundImage: s.backgroundImage,
      opacity: s.opacity,
      backgroundColor: s.backgroundColor,
      isTarget: node === el,
    });
    node = node.parentElement;
  }
  const style = getComputedStyle(el);
  return {
    missing: false,
    text: el.textContent.trim().slice(0, 60),
    hitStack: stack.slice(0, 4).map(describe),
    selfOnTop: top !== undefined && (top === el || el.contains(top)),
    color: style.color,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    layers,
  };
}

function parseRgba(value: string): Rgba | null {
  const m = /rgba?\(([^)]+)\)/.exec(value);
  if (!m?.[1]) return null;
  const [r = 0, g = 0, b = 0, a = 1] = m[1]
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number);
  return [r, g, b, a];
}

function over(top: Rgba, under: Rgba): Rgba {
  const a = top[3] + under[3] * (1 - top[3]);
  if (a === 0) return [0, 0, 0, 0];
  const mix = (i: 0 | 1 | 2) =>
    (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a;
  return [mix(0), mix(1), mix(2), a];
}

function linear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: Rgba): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrastOf(a: Rgba, b: Rgba): number {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

function requiredRatio(fontSize: string, fontWeight: string): number {
  const size = Number.parseFloat(fontSize);
  const bold = Number(fontWeight) >= 700;
  return size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
}

function layerColour(layer: RawLayer): Rgba | string | null {
  if (layer.backgroundImage !== 'none')
    return `background image on ${layer.description}`;
  if (!layer.isTarget && Number(layer.opacity) < 1)
    return `translucent ancestor ${layer.description}`;
  const bg = parseRgba(layer.backgroundColor);
  return bg !== null && bg[3] > 0 ? bg : null;
}

function backdropOf(layers: readonly RawLayer[]): Rgba | string {
  const painted: Rgba[] = [];
  for (const layer of layers) {
    const colour = layerColour(layer);
    if (typeof colour === 'string') return colour;
    if (colour === null) continue;
    painted.push(colour);
    if (colour[3] === 1) break;
  }
  let fill: Rgba = WHITE;
  for (const colour of painted.reverse()) fill = over(colour, fill);
  return fill;
}

function findingFor(target: string, raw: RawTarget): ContrastFinding {
  const defaults: ContrastFinding = {
    target,
    text: '',
    hitStack: [],
    selfOnTop: false,
    foreground: '',
    background: null,
    ratio: null,
    required: 4.5,
    undetermined: null,
  };
  if (raw.missing) return { ...defaults, undetermined: 'target not found' };
  const base: ContrastFinding = {
    ...defaults,
    text: raw.text,
    hitStack: raw.hitStack,
    selfOnTop: raw.selfOnTop,
    foreground: raw.color,
    required: requiredRatio(raw.fontSize, raw.fontWeight),
  };
  const fill = backdropOf(raw.layers);
  const fg = parseRgba(raw.color);
  if (typeof fill === 'string' || !fg)
    return {
      ...base,
      undetermined: typeof fill === 'string' ? fill : 'unparsed colour',
    };
  const rgb = fill.slice(0, 3).map(Math.round).join(', ');
  return {
    ...base,
    background: `rgb(${rgb})`,
    ratio: contrastOf(over(fg, fill), fill),
    undetermined: null,
  };
}

export async function diagnoseContrast(
  page: Page,
  targets: readonly string[]
): Promise<ContrastFinding[]> {
  const findings: ContrastFinding[] = [];
  for (const target of targets.slice(0, 80)) {
    const raw = await page.evaluate(collectTarget, target);
    findings.push(findingFor(target, raw));
  }
  return findings;
}
