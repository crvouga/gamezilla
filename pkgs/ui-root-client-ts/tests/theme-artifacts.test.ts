import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { breakpoint } from '@pkgs/ui-root-shared-ts/breakpoints';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';

const SRC = join(import.meta.dir, '..', 'src');

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
}

async function read(name: string): Promise<string> {
  return Bun.file(join(SRC, name)).text();
}

describe('theme.css', () => {
  test('every palette role has a var-backed @theme color', async () => {
    const css = (await read('theme.css'))
      .replace(/\s+/g, ' ')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')');
    for (const token of Object.keys(COLOR_PALETTE)) {
      const name = kebab(token);
      expect(css).toContain(`--color-${name}: var(--ui-color-${name});`);
    }
  });

  test('breakpoints are the token breakpoints', async () => {
    const css = await read('theme.css');
    for (const [name, px] of Object.entries(breakpoint)) {
      expect(css).toContain(`--breakpoint-${name}: ${px}px;`);
    }
    expect(css.match(/--breakpoint-[a-z0-9]+:/g)?.length).toBe(
      Object.keys(breakpoint).length
    );
  });

  test('every stock Tailwind namespace is cleared', async () => {
    const css = await read('theme.css');
    for (const namespace of [
      'color',
      'text',
      'font',
      'font-weight',
      'leading',
      'tracking',
      'radius',
      'shadow',
      'ease',
      'animate',
      'container',
      'breakpoint',
    ]) {
      expect(css).toContain(`--${namespace}-*: initial;`);
    }
  });

  // regression: theme-shadow-token-leading-newline
  test('there is one shadow, and it is the float token', async () => {
    const css = await read('theme.css');
    expect(css.match(/^[\t ]*--shadow-[a-z]+:/gm)).toEqual([
      '  --shadow-float:',
    ]);
  });
});

describe('hosts.css', () => {
  test('is layered so Tailwind utilities can override host defaults', async () => {
    const css = await read('hosts.css');
    const layer = css.indexOf('@layer components');
    expect(layer).toBeGreaterThanOrEqual(0);
    expect(css.indexOf('.box {')).toBeGreaterThan(layer);
  });

  test('type roles read only the type tokens', async () => {
    const css = await read('hosts.css');
    const roles = css.slice(
      css.indexOf('.textBody {'),
      css.indexOf('.clickable {')
    );
    expect(roles).not.toMatch(/font-size:\s*\d/);
    expect(roles).not.toMatch(/font-weight:\s*\d/);
    expect(roles).not.toMatch(/line-height:\s*\d/);
  });
});

function findLayerEnd(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const ch = css.charAt(i);
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth === 0) return i + 1;
  }
  return css.length;
}

function unlayeredCss(css: string): string {
  const body = css.replace(/^@import\s+[^;]+;\s*$/gm, '');
  let out = '';
  let skipUntil = 0;
  for (let i = 0; i < body.length; i++) {
    if (i < skipUntil) continue;
    if (body.startsWith('@layer ', i)) {
      const open = body.indexOf('{', i);
      if (open < 0) return out.trim();
      skipUntil = findLayerEnd(body, open);
      continue;
    }
    out += body.charAt(i);
  }
  return out.trim();
}

describe('application.css', () => {
  test('layers app-shell defaults in @layer base so button and component styles win', async () => {
    const css = await read('application.css');
    const layer = css.indexOf('@layer base');
    expect(layer).toBeGreaterThanOrEqual(0);
    expect(css.indexOf('html[data-app-shell] {')).toBeGreaterThan(layer);
    expect(unlayeredCss(css)).toBe('');
  });
});
