import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';
import {
  documentThemeBootScript,
  withDocumentPalette,
} from '@pkgs/ui-root-shared-ts/document-palette';
import { DISPLAY_FONT_PRELOAD_PATTERN } from '@pkgs/ui-root-shared-ts/fonts';
import type { PluginOption } from 'vite';
import { inlineDocumentFragments } from './inline-document-fragments';
import { preloadFont } from './preload-font';

export type DesignSystemViteOptions = {
  readonly documentFragments: Readonly<Record<string, string>>;
  readonly preloadDisplayFont?: boolean | undefined;
};

export type DesignSystemViteSetup = {
  readonly plugins: readonly PluginOption[];
  readonly define: Readonly<Record<string, string>>;
};

/**
 * Composes Vite plugins and compile-time canvas definitions required by the
 * design system's anti-FOUC document boot script and optional display font preload.
 */
export function designSystemViteSetup(
  options: DesignSystemViteOptions
): DesignSystemViteSetup {
  const plugins: PluginOption[] = [
    inlineDocumentFragments(options.documentFragments, withDocumentPalette, {
      bootScript: documentThemeBootScript(),
    }),
  ];
  if (options.preloadDisplayFont === true) {
    plugins.push(preloadFont(DISPLAY_FONT_PRELOAD_PATTERN));
  }
  return {
    plugins,
    define: {
      'import.meta.env.APP_CANVAS_COLOR': JSON.stringify(
        COLOR_PALETTE.background
      ),
    },
  };
}
