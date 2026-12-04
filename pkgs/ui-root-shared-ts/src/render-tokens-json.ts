import { present } from '@pkgs/assert-root-shared-ts/present';
import { COLOR_PALETTE, COLOR_PALETTES } from './color-palette';
import { fonts } from './fonts';
import { duration } from './motion';
import {
  fontLeading,
  fontSize,
  fontWeight,
  radiusRole,
  spaceSize,
} from './scale';
import { controlSize, iconSize } from './sizes';
import { textStyles } from './typography';

function tokenNamed<V>(table: Readonly<Record<string, V>>, name: string): V {
  return present(
    Object.hasOwn(table, name) ? table[name] : undefined,
    `design token ${name}`
  );
}

function resolvedTextStyles() {
  return Object.fromEntries(
    Object.entries(textStyles).map(([name, parts]) => [
      name,
      {
        fontFamily: tokenNamed(fonts, parts.family),
        fontSize: tokenNamed(fontSize, parts.size),
        fontWeight: tokenNamed(fontWeight, parts.weight),
        lineHeight: tokenNamed(fontLeading, parts.leading),
      },
    ])
  );
}

export function renderTokensJson(): string {
  const tokens = {
    $description:
      'GENERATED from pkgs/ui-root-shared-ts/src/design-tokens.json — do not edit. Every value resolved; px for dimensions, ms for durations.',
    color: COLOR_PALETTE,
    colorLight: COLOR_PALETTES.light,
    textStyle: resolvedTextStyles(),
    font: fonts,
    space: spaceSize,
    radius: radiusRole,
    iconSize,
    controlSize,
    duration,
  };
  return `${JSON.stringify(tokens, null, 2)}\n`;
}
