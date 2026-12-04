import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { contrastRatio, parseColor } from '@pkgs/ui-root-shared-ts/contrast';
import type { Component } from 'solid-js';
import {
  type Declaration,
  declarations,
  resolve,
  rootVariables,
  shadowLayers,
} from './css-resolution';
import { flatTheme, productionTheme, THEME_CONTRACT } from './flat-theme';
import { renderUi } from './render';

const ALL = declarations();
const production = new Map([...rootVariables(), ...productionTheme()]);
const flat = new Map([...rootVariables(), ...flatTheme()]);

const FEEDBACK_SELECTOR =
  /:(?:hover|active)\b|\[aria-(?:pressed|selected|current|checked)=|\[data-(?:pressed|selected|active)=/;

function describeUse(use: Declaration): string {
  return `${use.file} ${use.selector} { ${use.property}: ${use.value} }`;
}

function themeFinishGradients(
  use: Declaration,
  theme: ReadonlyMap<string, string>
): string[] {
  if (!/^background(?:-image)?$/.test(use.property)) return [];
  return topLevelLayers(use.value)
    .filter((layer) => /^var\(--ui-finish-[\w-]+\)$/.test(layer))
    .map((layer) => resolve(layer, theme))
    .filter((layer) => layer.includes('gradient('));
}

function topLevelLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      layers.push(value.slice(from, i).trim());
      from = i + 1;
    }
  }
  layers.push(value.slice(from).trim());
  return layers.map((layer) =>
    layer.replace(/\s+(?:var\(--ui-color-[\w-]+\)|#\w+)$/, '')
  );
}

function castLayers(value: string): string[] {
  return shadowLayers(value).filter(
    (layer) =>
      layer !== 'none' &&
      !layer.startsWith('inset ') &&
      !layer.startsWith('0 0 0 ')
  );
}

describe('the theme contract', () => {
  test('a flat theme answers exactly the variables the production theme owns', () => {
    expect([...flatTheme().keys()].sort()).toEqual(
      [...new Set(THEME_CONTRACT)].sort()
    );
  });

  test('every theme-owned variable a stylesheet reads is in the contract', () => {
    const owned = new Set(THEME_CONTRACT);
    const stray = new Set<string>();
    for (const use of ALL) {
      for (const match of use.value.matchAll(
        /var\((--ui-(?:finish|elev|drop|motion)-[\w-]+)/g
      )) {
        if (
          !owned.has(match[1] ?? '') &&
          !(match[1] ?? '').startsWith('--ui-lip')
        ) {
          stray.add(`${match[1]} in ${use.file}`);
        }
      }
    }
    expect([...stray]).toEqual([]);
  });

  test('the production theme is dimensional, so the flat one proves something', () => {
    const cast = ALL.filter(
      (use) =>
        use.property === 'box-shadow' &&
        castLayers(resolve(use.value, production)).length > 0
    );
    expect(cast.length).toBeGreaterThan(50);
    const gradients = ALL.filter(
      (use) => themeFinishGradients(use, production).length > 0
    );
    expect(gradients.length).toBeGreaterThan(50);
  });
});

describe('under the flat theme the unmodified stylesheets draw no depth', () => {
  test('no surface casts a shadow', () => {
    const casting = ALL.filter(
      (use) =>
        use.property === 'box-shadow' &&
        castLayers(resolve(use.value, flat)).length > 0
    ).map(describeUse);
    expect(casting).toEqual([]);
  });

  test('no drop shadow filter survives', () => {
    const filters = ALL.filter(
      (use) =>
        use.property === 'filter' &&
        resolve(use.value, flat).includes('drop-shadow(')
    ).map(describeUse);
    expect(filters).toEqual([]);
  });

  test('no theme finish paints a gradient', () => {
    const painted = ALL.filter(
      (use) => themeFinishGradients(use, flat).length > 0
    ).map(describeUse);
    expect(painted).toEqual([]);
  });

  test('nothing moves under a pointer', () => {
    const moving = ALL.filter(
      (use) =>
        use.property === 'transform' &&
        FEEDBACK_SELECTOR.test(use.selector) &&
        /translate|scale|rotate/.test(resolve(use.value, flat))
    ).map(describeUse);
    expect(moving).toEqual([]);
  });

  test('a recessed field still shows its edge at the contrast a boundary needs', () => {
    const edge = shadowLayers(flat.get('--ui-elev-inset') ?? '');
    expect(edge).toHaveLength(1);
    for (const scheme of ['dark', 'light'] as const) {
      const palette = COLOR_PALETTES[scheme];
      for (const surface of [
        'background',
        'surface',
        'surfaceMuted',
      ] as const) {
        const edgeInk = parseColor(palette.textSecondary);
        const face = parseColor(palette[surface]);
        if (!edgeInk || !face) throw new Error(`unparsable ${surface}`);
        expect(
          contrastRatio(edgeInk, face),
          `${scheme} ${surface}`
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

const fixtureRoots = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => new URL(`../../${name}/src/`, import.meta.url));
const fixtures = fixtureRoots
  .flatMap((root) =>
    readdirSync(root, { recursive: true })
      .map((file) => slashPath(String(file)))
      .filter((name) => name.endsWith('.example.tsx'))
      .map((name) => ({ root, name }))
  )
  .sort((a, b) => a.name.localeCompare(b.name));

function applyTheme(theme: ReadonlyMap<string, string>): () => void {
  const style = document.documentElement.style;
  for (const [name, value] of theme) style.setProperty(name, value);
  return () => {
    for (const name of theme.keys()) style.removeProperty(name);
  };
}

function structure(): string {
  return document.body.innerHTML
    .replace(/(\s(?:id|for|aria-[a-z]+|href|data-theme)=")[^"]*(")/g, '$1#$2')
    .replace(/\bcl-\d+/g, 'cl-#')
    .replace(/\d+(?:\.\d+)?px/g, 'Npx');
}

function structureWithoutColorValues(html: string): string {
  return html
    .replace(/(?:#|%23)[0-9a-fA-F]{3,8}\b/g, '#HEX')
    .replace(/(?:rgba?|hsla?)\([^)]*\)/g, 'color(#)');
}

function isExampleModule(value: unknown): value is { default: Component } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'default' in value &&
    typeof value.default === 'function'
  );
}

async function loadExample(file: string, root: URL): Promise<Component> {
  const loaded: unknown = await import(new URL(file, root).href);
  if (!isExampleModule(loaded))
    throw new Error(`${file} has no default component export`);
  return loaded.default;
}

async function mounted(
  file: string,
  root: URL,
  colorScheme: ColorScheme = 'dark'
): Promise<string> {
  document.body.innerHTML = '';
  const Example = await loadExample(file, root);
  const { unmount } = renderUi(
    () => (
      <SurfaceStackProvider>
        <Example />
      </SurfaceStackProvider>
    ),
    { colorScheme }
  );
  const html = structure();
  unmount();
  return html;
}

describe('the same unmodified fixtures under both themes', () => {
  for (const { root, name } of fixtures) {
    test(`${name} renders the same structure`, async () => {
      const restoreProduction = applyTheme(production);
      const before = await mounted(name, root, 'dark');
      const light = await mounted(name, root, 'light');
      restoreProduction();
      const restoreFlat = applyTheme(flat);
      const after = await mounted(name, root, 'dark');
      restoreFlat();
      expect(after).toBe(before);
      expect(structureWithoutColorValues(light)).toBe(
        structureWithoutColorValues(before)
      );
    });
  }
});
