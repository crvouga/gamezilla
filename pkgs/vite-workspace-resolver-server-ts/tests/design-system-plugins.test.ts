import { describe, expect, test } from 'bun:test';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';
import { designSystemViteSetup } from '@pkgs/vite-workspace-resolver-server-ts/design-system-plugins';

describe('designSystemViteSetup', () => {
  test('provides the boot canvas color and inline document fragment plugin', () => {
    const setup = designSystemViteSetup({
      documentFragments: { 'opening.css': '/tmp/opening.css' },
    });
    expect(setup.define).toEqual({
      'import.meta.env.APP_CANVAS_COLOR': JSON.stringify(
        COLOR_PALETTE.background
      ),
    });
    expect(setup.plugins).toHaveLength(1);
  });

  test('includes the display font preload plugin when requested', () => {
    const setup = designSystemViteSetup({
      documentFragments: { 'opening.css': '/tmp/opening.css' },
      preloadDisplayFont: true,
    });
    expect(setup.plugins).toHaveLength(2);
  });
});
