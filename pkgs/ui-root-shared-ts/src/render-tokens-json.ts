import { COLOR_PALETTE } from './color-palette';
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

function resolvedTextStyles() {
  return Object.fromEntries(
    Object.entries(textStyles).map(([name, parts]) => [
      name,
      {
        fontFamily: fonts[parts.family as keyof typeof fonts],
        fontSize: fontSize[parts.size as keyof typeof fontSize],
        fontWeight: fontWeight[parts.weight as keyof typeof fontWeight],
        lineHeight: fontLeading[parts.leading as keyof typeof fontLeading],
      },
    ])
  );
}

export function renderTokensJson(): string {
  const tokens = {
    $description:
      'GENERATED from pkgs/ui-root-shared-ts/src/design-tokens.json — do not edit. Every value resolved; px for dimensions, ms for durations.',
    color: COLOR_PALETTE,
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
