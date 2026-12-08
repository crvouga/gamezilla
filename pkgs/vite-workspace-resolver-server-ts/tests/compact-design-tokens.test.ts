import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  compactDesignTokensJson,
  stripDesignTokenMetadata,
} from '@pkgs/vite-workspace-resolver-server-ts/compact-design-tokens';

const TOKENS_PATH = resolve(
  import.meta.dir,
  '../../ui-root-shared-ts/src/design-tokens.json'
);

describe('compactDesignTokens', () => {
  test('strips $description, $type, and redundant sRGB components when hex is present', () => {
    const sample = {
      $description: 'root description',
      color: {
        $type: 'color',
        bg: {
          $description: 'canvas background',
          $value: {
            colorSpace: 'srgb',
            components: [0.078, 0.071, 0.122],
            hex: '#14121f',
          },
        },
        alphaOnly: {
          $value: {
            colorSpace: 'srgb',
            components: [1, 1, 1],
            alpha: 0.5,
          },
        },
      },
    };
    expect(stripDesignTokenMetadata(sample)).toEqual({
      color: {
        bg: {
          $value: {
            colorSpace: 'srgb',
            hex: '#14121f',
          },
        },
        alphaOnly: {
          $value: {
            colorSpace: 'srgb',
            components: [1, 1, 1],
            alpha: 0.5,
          },
        },
      },
    });
  });

  test('meaningfully compacts design-tokens.json while producing valid JSON', () => {
    const raw = readFileSync(TOKENS_PATH, 'utf8');
    const compacted = compactDesignTokensJson(raw);
    expect(compacted.length).toBeLessThan(
      JSON.stringify(JSON.parse(raw)).length
    );
    const parsed: unknown = JSON.parse(compacted);
    expect(
      typeof parsed === 'object' &&
        parsed !== null &&
        'color' in parsed &&
        'space' in parsed &&
        !('$description' in parsed)
    ).toBe(true);
  });
});
