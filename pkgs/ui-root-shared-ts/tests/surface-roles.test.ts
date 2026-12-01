import { describe, expect, test } from 'bun:test';
import { materialVariables } from '@pkgs/ui-root-shared-ts/document-palette';
import { ringSize } from '@pkgs/ui-root-shared-ts/sizes';
import {
  BOARD_MATERIAL_FINISHES,
  FREE_ELEVATIONS,
  pairingAllowed,
  SURFACE_ROLES,
} from '@pkgs/ui-root-shared-ts/surface-roles';
import tokens from '../src/design-tokens.json' with { type: 'json' };

type Layer = {
  readonly color: string;
  readonly inset: boolean;
  readonly x: number;
  readonly y: number;
  readonly blur: number;
};

function elevationLayers(name: string): readonly Layer[] {
  const group = tokens.shadow as Record<string, { $value: unknown }>;
  const value = group[name]?.$value;
  if (!Array.isArray(value)) throw new Error(`elevation ${name} has no layers`);
  return value.map((layer) => ({
    color: String(layer.color).replace('{color.', '').replace('}', ''),
    inset: layer.inset === true,
    x: layer.offsetX.value,
    y: layer.offsetY.value,
    blur: layer.blur.value,
  }));
}

const ELEVATION_NAMES = Object.keys(tokens.shadow).filter(
  (key) => !key.startsWith('$')
);
const FINISHES = materialVariables()
  .map(([name]) => name)
  .filter((name) => name.startsWith('--ui-finish-'))
  .map((name) => name.slice('--ui-finish-'.length));
const ELEVATIONS = materialVariables()
  .map(([name]) => name)
  .filter((name) => name.startsWith('--ui-elev-'))
  .map((name) => name.slice('--ui-elev-'.length));
const ROLE_FINISHES = Object.values(SURFACE_ROLES).flatMap((r) => r.finishes);
const ROLE_ELEVATIONS = Object.values(SURFACE_ROLES).flatMap(
  (r) => r.elevations
);

describe('surface roles', () => {
  test('every finish and elevation a role names exists', () => {
    expect(FINISHES).toEqual(expect.arrayContaining([...ROLE_FINISHES]));
    expect(ELEVATIONS).toEqual(expect.arrayContaining([...ROLE_ELEVATIONS]));
  });

  test('no finish or elevation exists outside a role or a board material', () => {
    const owned = new Set([...ROLE_FINISHES, ...BOARD_MATERIAL_FINISHES]);
    expect(FINISHES.filter((name) => !owned.has(name))).toEqual([]);
    const ownedElevations = new Set([...ROLE_ELEVATIONS, ...FREE_ELEVATIONS]);
    expect(ELEVATIONS.filter((name) => !ownedElevations.has(name))).toEqual([]);
  });

  test('a key and the same key pressed share one set of faces', () => {
    const { interactive, pressed } = SURFACE_ROLES;
    for (const face of interactive.finishes) {
      expect(pressed.finishes).toContain(face);
    }
  });

  test('a recessed surface never takes a cast shadow and a raised one never an inset', () => {
    expect(pairingAllowed('slot', ['card'])).toBe(false);
    expect(pairingAllowed('surface', ['inset'])).toBe(false);
    expect(pairingAllowed('surface', ['button'])).toBe(false);
    expect(pairingAllowed('raised', ['button'])).toBe(true);
    expect(pairingAllowed('slot', ['inset', 'card'])).toBe(true);
  });
});

describe('lighting', () => {
  const LIT = /^(?:highlight|highlightFaint|edgeLight)$/;

  test('light falls from the upper left: nothing is cast toward it', () => {
    for (const name of ELEVATION_NAMES) {
      for (const layer of elevationLayers(name).filter((l) => !l.inset)) {
        expect(layer.x, `${name} casts left`).toBeGreaterThanOrEqual(0);
        expect(layer.y, `${name} casts up`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test('a lit edge sits on the upper left of what it lights', () => {
    for (const name of ELEVATION_NAMES) {
      for (const layer of elevationLayers(name).filter(
        (l) => l.inset && LIT.test(l.color)
      )) {
        expect(layer.x, `${name} lights its right edge`).toBeGreaterThanOrEqual(
          0
        );
        expect(layer.y, `${name} lights its lower edge`).toBeGreaterThanOrEqual(
          0
        );
      }
    }
  });

  test('inner shade pools under an upper lip or gathers on the lower right', () => {
    for (const name of ELEVATION_NAMES) {
      for (const layer of elevationLayers(name).filter(
        (l) => l.inset && !LIT.test(l.color) && (l.x !== 0 || l.y !== 0)
      )) {
        const underLip = layer.x === 0 && layer.y > 0;
        const lowerRight = layer.x <= 0 && layer.y <= 0;
        expect(underLip || lowerRight, `${name} shades ${layer.x},${layer.y}`).toBe(
          true
        );
      }
    }
  });

  test('the further a surface stands from the table, the longer its cast', () => {
    const reach = (name: string) =>
      Math.max(
        ...elevationLayers(name)
          .filter((l) => !l.inset)
          .map((l) => l.y + l.blur)
      );
    expect(reach('buttonPressed')).toBeLessThan(reach('button'));
    expect(reach('piece')).toBeLessThan(reach('card'));
    expect(reach('card')).toBeLessThan(reach('bar'));
    expect(reach('bar')).toBeLessThan(reach('overlay'));
  });
});

describe('rings', () => {
  test('widths grow from a seam to a selection band', () => {
    const { hairline, edge, focus, band } = ringSize;
    expect(hairline).toBeLessThan(edge);
    expect(edge).toBeLessThan(focus);
    expect(focus).toBeLessThan(band);
  });
});
