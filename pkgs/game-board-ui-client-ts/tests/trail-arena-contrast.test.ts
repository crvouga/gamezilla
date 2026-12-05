import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  COLOR_PALETTE,
  isColorTokenName,
} from '@pkgs/ui-root-shared-ts/color-palette';

const repo = join(import.meta.dir, '../../..');
const read = (path: string) => readFileSync(join(repo, path), 'utf8');

function tokenHex(name: string): string {
  if (!isColorTokenName(name)) return '';
  return COLOR_PALETTE[name].slice(0, 7);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

const sheet = read(
  'pkgs/game-ui-client-ts/src/trail-arena-parts/trail-arena.module.css'
);

function tokenOf(selector: string, property: string): string | undefined {
  const block = sheet.split(`\n${selector} {`)[1]?.split('}')[0] ?? '';
  return new RegExp(`${property}: var\\(--ui-color-([a-z-]+)\\);`).exec(
    block
  )?.[1];
}

function arenaHex(local: string): string {
  const name =
    new RegExp(
      `--ui-color-${local}: var\\(--ui-color-game-light-cycles-([a-z]+)\\);`
    ).exec(sheet)?.[1] ?? local.replace('game-light-cycles-', '');
  const key = `gameLightCycles${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  return tokenHex(key);
}

test('rider letters read on every head and the crash cross reads on its badge', () => {
  expect(tokenOf('.mark', 'fill')).toBe('background');
  expect(sheet.split('.disc {')[1]?.split('}')[0]).toContain(
    'fill: var(--rider-color);'
  );
  expect(tokenOf('.crashBadge', 'fill')).toBe('destructive-surface');
  expect(tokenOf('.crashCross', 'stroke')).toBe('background');
  const riders = [
    ...sheet.matchAll(
      /\.arena \[data-rider="\d"\] \{\s*--rider-color: var\(--ui-color-(game-light-cycles-[a-z]+)\);/g
    ),
  ].map((match) => match[1] ?? '');
  expect(riders).toHaveLength(4);
  const ground = arenaHex('background');
  for (const rider of riders)
    expect(contrast(ground, arenaHex(rider))).toBeGreaterThanOrEqual(4.5);
  const badge = tokenHex('destructiveSurface');
  expect(contrast(badge, ground)).toBeGreaterThanOrEqual(3);
});

// regression: light-cycles-crash-badge-in-rider-colour
// regression: light-cycles-crashed-letter-faint
test("a crash is never drawn in a rider's colour, and a crashed rider's letter is not dimmed", () => {
  const riders = new Set(
    [...sheet.matchAll(/--rider-color: var\(--ui-color-([a-z-]+)\);/g)].map(
      (match) => match[1]
    )
  );
  for (const [selector, property] of [
    ['.crashBadge', 'fill'],
    ['.crashCross', 'stroke'],
  ] as const) {
    const token = tokenOf(selector, property) ?? '';
    const resolved =
      new RegExp(`--ui-color-${token}: var\\(--ui-color-([a-z-]+)\\);`).exec(
        sheet
      )?.[1] ?? token;
    expect(riders.has(resolved)).toBe(false);
  }
  expect(sheet).not.toMatch(/\.head\[data-alive="false"\] \{[^}]*opacity/);
  const ground = arenaHex('background');
  for (const rider of riders)
    expect(contrast(arenaHex(rider ?? ''), ground)).toBeGreaterThanOrEqual(4.5);
});

// regression: light-cycles-arena-focus-ring-invisible-on-light-page
test('keyboard focus thickens the arena wall and keeps it visible', () => {
  const focusedWall = '.arena:focus-visible .wall';
  expect(tokenOf(focusedWall, 'stroke')).toBe('focus-ring');
  const material = read(
    'pkgs/game-ui-client-ts/src/trail-arena-parts/index.tsx'
  );
  const deck =
    material.split('`${props.id}-deck`')[1]?.split('<SvgFinish')[0] ?? '';
  const backgrounds = [
    ...deck.matchAll(
      /(?:color: '|tone=")var\(--ui-color-game-light-cycles-([a-z]+)\)/g
    ),
  ];
  expect(backgrounds.length).toBeGreaterThan(0);
  for (const stop of backgrounds)
    expect(
      contrast(arenaHex('focus-ring'), arenaHex(stop[1] ?? ''))
    ).toBeGreaterThanOrEqual(3);
  const width = (selector: string) =>
    Number(
      /stroke-width: ([\d.]+);/.exec(
        sheet.split(`\n${selector} {`)[1]?.split('}')[0] ?? ''
      )?.[1]
    );
  expect(width(focusedWall)).toBeGreaterThan(width('.wall'));
  const ground = arenaHex('background');
  const ring = arenaHex('focus-ring');
  const page = tokenHex('background');
  expect(contrast(ring, ground)).toBeGreaterThanOrEqual(3);
  expect(
    Math.max(contrast(ground, page), contrast(ring, page))
  ).toBeGreaterThanOrEqual(3);
});
