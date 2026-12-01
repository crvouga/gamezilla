import type {
  ColorTone,
  IconSizeToken,
} from '@pkgs/ui-root-shared-ts/token-names';
import { dynamic, type JSX } from '@solidjs/web';
import type { IconComponent } from '../create-icon/index';

export type IconGlyphProps = {
  /** The icon component to draw. */
  icon: IconComponent;
  /** Default `md` (20). */
  size?: IconSizeToken | undefined;
  /** Unset follows the surrounding surface. */
  tone?: ColorTone | undefined;
  /** A heavier stroke, for the chosen item of a set. */
  bold?: boolean | undefined;
  /** Accessible name. Unset, the icon is decorative. */
  label?: string | undefined;
};

/**
 * `Icon` -- renders an icon component chosen at run time, at a token size
 * and in a tone. It is how a screen draws an icon it holds in a value (a
 * row's `icon`, a tab's `Icon`), which a JSX tag cannot do reactively.
 *
 * An icon named in the source is written directly (`<ClockIcon />`). Unset,
 * `tone` follows the surface the icon sits on, so an icon in a filled button
 * matches the label.
 *
 * @example
 * ```tsx
 * <Icon icon={props.row.icon} size="md" />
 * <Icon icon={muted() ? VolumeXIcon : Volume2Icon} tone="secondary" label={t`Sound`} />
 * ```
 */
export function Icon(props: IconGlyphProps): JSX.Element {
  const Glyph = dynamic(() => props.icon);
  return (
    <Glyph
      size={props.size}
      tone={props.tone}
      bold={props.bold}
      label={props.label}
    />
  );
}
