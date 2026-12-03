import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { IconButton, iconButtonPixels } from '../icon-button/index';
import { ChevronLeftIcon } from '../icons';

export type BackIconButtonProps = {
  onClick: () => void;
  /** Diameter in pixels. Defaults to 40. */
  size?: number | undefined;
  /** Plate color token. Defaults to none (transparent). */
  background?: ColorTokenName | undefined;
  /** Label override. Defaults to localized "Back". */
  label?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const ICON_SIZE = 'md';

/**
 * `BackIconButton` -- icon button rendering a left chevron: a 20px outline
 * glyph in text color in a 40px disc, unfilled so the header stays quiet;
 * the hover / press tint shows the hit target.
 *
 * Centralizes the "back" affordance so every screen uses the same icon,
 * size, hit target, and accessible name.
 *
 * @example
 * ```tsx
 * <BackIconButton onClick={onBack} />
 * ```
 */
export function BackIconButton(props: BackIconButtonProps): JSX.Element {
  const { t } = useLingui();
  const size = (): number => props.size ?? 40;
  const label = (): string => props.label ?? t`Back`;
  return (
    <IconButton
      size={iconButtonPixels(size())}
      background={props.background}
      onClick={() => props.onClick()}
      cue="back"
      label={label()}
      aria-label={label()}
      dataSet={{ component: 'BackIconButton', ...props.dataSet }}
    >
      <ChevronLeftIcon size={ICON_SIZE} tone="default" />
    </IconButton>
  );
}
