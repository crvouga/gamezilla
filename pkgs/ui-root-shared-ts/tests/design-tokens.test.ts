import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { breakpoint } from '@pkgs/ui-root-shared-ts/breakpoints';
import {
  COLOR_PALETTE,
  COLOR_PALETTES,
} from '@pkgs/ui-root-shared-ts/color-palette';
import { DOCUMENT_BACKGROUND_COLORS } from '@pkgs/ui-root-shared-ts/colors-types';
import { renderTokensCss } from '@pkgs/ui-root-shared-ts/css-vars';
import {
  designTokenPaths,
  validateDesignTokens,
} from '@pkgs/ui-root-shared-ts/design-tokens-validate';
import { fonts } from '@pkgs/ui-root-shared-ts/fonts';
import { layer } from '@pkgs/ui-root-shared-ts/layers';
import { duration, easing } from '@pkgs/ui-root-shared-ts/motion';
import {
  renderTokenNamesTs,
  tokenScales,
} from '@pkgs/ui-root-shared-ts/render-token-names';
import {
  borderRadius,
  fontLeading,
  fontSize,
  fontWeight,
  radiusRole,
  spaceSize,
  spacing,
} from '@pkgs/ui-root-shared-ts/scale';
import { controlSize, iconSize, maxWidth } from '@pkgs/ui-root-shared-ts/sizes';
import {
  COLOR_TONES,
  SPACE_TOKENS,
  SURFACE_TONES,
  TEXT_STYLES,
} from '@pkgs/ui-root-shared-ts/token-names';
import { surfaceToneColor, textToneColor } from '@pkgs/ui-root-shared-ts/tones';
import { textStyles } from '@pkgs/ui-root-shared-ts/typography';

const SRC = join(import.meta.dir, '..', 'src');
const CANONICAL = join(SRC, 'design-tokens.json');

async function readTokens(): Promise<unknown> {
  return JSON.parse(await Bun.file(CANONICAL).text());
}

describe('design-tokens.json', () => {
  test('is a valid W3C Design Tokens tree', async () => {
    expect(validateDesignTokens(await readTokens())).toEqual([]);
  });

  test('holds every group the design system reads', async () => {
    const paths = designTokenPaths(await readTokens());
    for (const path of [
      'color.background',
      'tone.text.secondary',
      'tone.surface.muted',
      'space.scale.4',
      'space.size.md',
      'shadow.overlay',
      'font.size.base',
      'font.leading.base',
      'font.lineHeight.normal',
      'font.weight.semibold',
      'radius.role.control',
      'motion.duration.fast',
      'motion.easing.standard',
      'size.icon.md',
      'size.control.md',
      'size.maxWidth.prose',
      'breakpoint.md',
      'layer.overlay',
      'opacity.muted',
    ]) {
      expect(paths).toContain(path);
    }
  });

  test('the validator rejects what the format forbids', () => {
    const issue = (tree: unknown): string =>
      validateDesignTokens(tree)
        .map((found) => `${found.path}: ${found.message}`)
        .join('; ');
    expect(issue({ a: { $value: 1 } })).toContain('no resolvable $type');
    expect(issue({ a: {} })).toContain('a leaf must have a $value');
    expect(issue({ a: { $type: 'number', $value: '{b}' } })).toContain(
      'alias {b} names no token'
    );
    expect(
      issue({
        a: { $type: 'number', $value: '{b}' },
        b: { $type: 'number', $value: '{a}' },
      })
    ).toContain('alias is circular');
    expect(
      issue({
        a: { $type: 'number', $value: '{b}' },
        b: { $type: 'dimension', $value: { value: 1, unit: 'px' } },
      })
    ).toContain('is a dimension, not a number');
    expect(
      issue({ a: { $type: 'dimension', $value: { value: 1, unit: 'em' } } })
    ).toContain('$value is not a dimension');
    expect(issue({ 'a.b': { $type: 'number', $value: 1 } })).toContain(
      'name contains'
    );
  });
});

const ascending = (values: readonly number[]) =>
  values.every((value, i) => i === 0 || value > (values[i - 1] ?? 0));

describe('values derived from the tokens', () => {
  test('the t-shirt spacing scale sits on the 4px grid and grows', () => {
    expect(spaceSize.none).toBe(0);
    expect(ascending(Object.values(spaceSize))).toBe(true);
    expect(Object.values(spacing).every((px) => px % 4 === 0)).toBe(true);
    expect(Object.values(spaceSize).every((px) => px % 4 === 0)).toBe(true);
  });

  test('the type scale grows, stays legible and its lines never overlap', () => {
    const sizes = Object.values(fontSize);
    const leading = Object.values(fontLeading);
    expect(ascending(sizes)).toBe(true);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
    expect(leading).toHaveLength(sizes.length);
    sizes.forEach((size, i) => {
      expect(leading[i]).toBeGreaterThanOrEqual(size);
    });
    expect(ascending(Object.values(fontWeight))).toBe(true);
  });

  test('every text style is named and composed of real steps', () => {
    expect(Object.keys(textStyles)).toEqual([...TEXT_STYLES]);
    for (const style of Object.values(textStyles)) {
      expect(Object.keys(fonts)).toContain(style.family);
      expect(Object.keys(fontSize)).toContain(style.size);
      expect(Object.keys(fontWeight)).toContain(style.weight);
      expect(Object.keys(fontLeading)).toContain(style.leading);
    }
  });
});

describe('values derived from the tokens', () => {
  test('radii grow from square to a pill', () => {
    expect(borderRadius.none).toBe(0);
    expect(ascending(Object.values(borderRadius))).toBe(true);
    expect(borderRadius.full).toBeGreaterThanOrEqual(
      Math.max(...Object.values(controlSize)) / 2
    );
  });

  test('feedback is quicker than a state change, a state change than a surface; only a game event celebrates longer', () => {
    expect(duration.instant).toBe(0);
    expect(ascending([duration.fast, duration.normal, duration.slow])).toBe(
      true
    );
    expect(duration.celebrate).toBeGreaterThan(duration.slow);
    for (const ms of Object.values(duration))
      expect(Number.isFinite(ms) && ms >= 0).toBe(true);
  });

  test('radius roles are the hierarchy steps', () => {
    const steps = Object.values(borderRadius);
    for (const radius of Object.values(radiusRole))
      expect(steps).toContain(radius);
    expect(radiusRole.none).toBe(borderRadius.none);
    expect(radiusRole.full).toBe(borderRadius.full);
    expect(
      ascending([radiusRole.sm, radiusRole.control, radiusRole.card]) &&
        radiusRole.sheet >= radiusRole.card
    ).toBe(true);
    expect(radiusRole.bar).toBeGreaterThanOrEqual(radiusRole.card);
  });

  test('sizes, breakpoints and layers read as px and plain numbers', () => {
    expect(ascending(Object.values(iconSize))).toBe(true);
    expect(controlSize.md).toBeGreaterThanOrEqual(44);
    expect(maxWidth.wide).toBeGreaterThan(breakpoint.md);
    expect(ascending(Object.values(breakpoint))).toBe(true);
    expect(layer.tooltip).toBeGreaterThan(layer.overlay);
    expect(layer.overlay).toBeGreaterThan(layer.surface);
  });

  test('fonts fall back to a generic family and easings are curves', () => {
    for (const stack of Object.values(fonts))
      expect(stack).toMatch(/\b(sans-serif|serif|monospace|system-ui)\s*$/);
    for (const curve of Object.values(easing))
      expect(curve).toMatch(/^(linear|ease[\w-]*|cubic-bezier\([^)]*\))$/);
  });

  test('every tone names a palette role', () => {
    const palette = Object.keys(COLOR_PALETTE);
    for (const role of [
      ...Object.values(textToneColor),
      ...Object.values(surfaceToneColor),
    ]) {
      expect(palette).toContain(role);
    }
    expect(textToneColor.secondary).toBe('textSecondary');
    expect(surfaceToneColor.muted).toBe('surfaceMuted');
  });
});

describe('theme metadata', () => {
  test('document background metadata matches the canonical color palettes', () => {
    expect(DOCUMENT_BACKGROUND_COLORS).toEqual({
      dark: COLOR_PALETTES.dark.background,
      light: COLOR_PALETTES.light.background,
    });
  });
});

describe('generated files', () => {
  test('token-names.ts is what the tokens render today', async () => {
    const current = await Bun.file(join(SRC, 'token-names.ts')).text();
    expect(current).toBe(renderTokenNamesTs());
  });

  test('every scale is exported under its array and its union', () => {
    const source = renderTokenNamesTs();
    for (const scale of tokenScales()) {
      expect(scale.names.length).toBeGreaterThan(0);
      expect(new Set(scale.names).size).toBe(scale.names.length);
      expect(source).toContain(`export const ${scale.list} = [`);
      expect(source).toContain(
        `export type ${scale.type} = (typeof ${scale.list})[number];`
      );
    }
    expect(Object.keys(spaceSize)).toEqual([...SPACE_TOKENS]);
    expect(COLOR_TONES.at(-1)).toBe('inherit');
    expect(SURFACE_TONES.at(-1)).toBe('transparent');
  });

  test('tokens.css carries a variable for every semantic scale name', () => {
    const css = renderTokensCss();
    expect(css.startsWith(':root {')).toBe(true);
    for (const name of SPACE_TOKENS) {
      expect(css).toContain(`  --ui-space-${name}: ${spaceSize[name]}px;`);
    }
    expect(css).toContain('  --ui-radius-control: 12px;');
    for (const name of TEXT_STYLES) {
      expect(css).toContain(`  --ui-text-${name}-size: var(--ui-font-size-`);
    }
    expect(css).toContain('  --ui-shadow-float: var(--ui-elev-overlay);');
    expect(css).toContain('  --ui-max-width-prose: 640px;');
    expect(css).toContain('  --ui-layer-overlay: 1000000;');
    expect(css).toContain('  --ui-opacity-muted: 55%;');
    expect(css).toContain('  --ui-color-background: var(--ui-color-bg);');
    expect(css).toContain(
      '  --ui-color-tint-subtle: color-mix(in srgb, var(--ui-color-primary) 24%, transparent);'
    );
    expect(css).toContain(
      '  --ui-elev-button: 0px 4px 0px 0px var(--ui-lip, var(--ui-color-secondary-lip)),'
    );
  });

  test('every runtime design-tokens.json import declares type: json for Node loaders', () => {
    const files = readdirSync(SRC).filter((name) => name.endsWith('.ts'));
    const offenders: string[] = [];
    for (const name of files) {
      const text = readFileSync(join(SRC, name), 'utf8');
      if (
        /import\s+(?!type\b)[^;]*['"]\.\/design-tokens\.json['"]/.test(text) &&
        !/from\s+['"]\.\/design-tokens\.json['"]\s+with\s*\{\s*type:\s*['"]json['"]\s*\}/.test(
          text
        )
      )
        offenders.push(name);
    }
    expect(offenders).toEqual([]);
  });
});
