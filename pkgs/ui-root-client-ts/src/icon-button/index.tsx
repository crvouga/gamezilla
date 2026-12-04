import { useTimers } from '@pkgs/clock-client-ts/solid';
import type {
  ColorTokenName,
  ColorTokens,
} from '@pkgs/ui-root-shared-ts/colors-types';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { resolveColor } from '@pkgs/ui-root-shared-ts/resolve-color';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { children, Show } from 'solid-js';
import { OnColorProvider } from '../on-color-context/index';
import type { UiCueChoice } from '../theme-context/index';
import { emitCue, useThemeTokens, useUiCue } from '../theme-context/index';
import type { TooltipPlacement } from '../tooltip/index';
import { Tooltip, useTooltipTrigger } from '../tooltip/index';

export type IconButtonVariant = 'icon' | 'avatar' | 'faces';

export type IconButtonTooltipMode = 'default' | 'hover' | 'none';

export const ICON_BUTTON_AVATAR_BORDER_WIDTH = 2;

export const ICON_BUTTON_MIN_HIT_TARGET = 44;

export const ICON_BUTTON_SIZES = {
  xs: 28,
  sm: 32,
  md: 40,
  lg: 44,
} as const;

export type IconButtonSize = keyof typeof ICON_BUTTON_SIZES;

declare const buttonPixelBrand: unique symbol;

export type IconButtonPixels = number & { readonly [buttonPixelBrand]: true };

function isIconButtonPixelValue(value: number): value is IconButtonPixels {
  return Number.isFinite(value);
}

export function iconButtonPixels(value: number): IconButtonPixels {
  if (!isIconButtonPixelValue(value))
    throw new RangeError(`iconButtonPixels needs a finite size, got ${value}`);
  return value;
}

function iconButtonEdge(
  size: IconButtonSize | IconButtonPixels | undefined
): number {
  return typeof size === 'number' ? size : ICON_BUTTON_SIZES[size ?? 'md'];
}

export const ICON_BUTTON_TOOLTIP_FLASH_MS = 1200;

export function iconButtonAvatarContentSize(size: number): number {
  return size - ICON_BUTTON_AVATAR_BORDER_WIDTH * 2;
}

export type IconButtonProps = {
  /** Tooltip + accessible name. Required: the icon alone names nothing. */
  label: JSX.Element;
  children: JSX.Element;
  onClick?: (() => void) | undefined;
  /** The sound cue a press plays; `none` when the press is announced elsewhere. */
  cue?: UiCueChoice | undefined;
  /** When true, shows the tooltip briefly after `onClick` (touch feedback). */
  flashTooltipOnClick?: boolean | undefined;
  /**
   * Tooltip behavior. Defaults to `'hover'` (pointer only) so programmatic
   * focus never pops a bubble. `'default'` = hover + keyboard `:focus-visible`;
   * `'none'` = no tooltip (label still used for a11y).
   */
  tooltip?: IconButtonTooltipMode | undefined;
  /** Static tooltip placement. Defaults to centered `bottom`. */
  tooltipPlacement?: TooltipPlacement | undefined;
  /** Keep the label visible outside scroll and clipping containers. */
  tooltipFloating?: boolean | undefined;
  /** Visual disc diameter: a named step. Defaults to `md` (40). */
  size?: IconButtonSize | IconButtonPixels | undefined;
  /** Color token for the plate behind the icon. Default: no plate. */
  background?: ColorTokenName | undefined;
  variant?: IconButtonVariant | undefined;
  disabled?: boolean | undefined;
  /** Overrides {@link label} for screen readers only. */
  'aria-label'?: string | undefined;
  /** Popup semantics for menu triggers. */
  'aria-haspopup'?: 'menu' | 'dialog' | 'listbox' | true | undefined;
  'aria-expanded'?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function labelLeafText(part: unknown): string | undefined {
  if (typeof part === 'string' || typeof part === 'number') return String(part);
  if (part !== null && typeof part === 'object' && 'textContent' in part)
    return typeof part.textContent === 'string' ? part.textContent : undefined;
  return undefined;
}

function resolveAriaLabel(
  label: JSX.Element,
  override: string | undefined
): string | undefined {
  if (override !== undefined) return override;
  const node: unknown = label;
  if (Array.isArray(node))
    return node
      .flat(Infinity)
      .map((part: unknown) => labelLeafText(part) ?? '')
      .join('');
  return labelLeafText(node);
}

function hitBoxClass(): string {
  return 'items-center justify-center rounded-full bg-transparent';
}

function hitBoxStyle(size: number): JSX.CSSProperties {
  const hit = Math.max(size, ICON_BUTTON_MIN_HIT_TARGET);
  return { 'min-width': `${hit}px`, 'min-height': `${hit}px` };
}

function discStyle(args: {
  size: number;
  bg: string;
  isAvatar: boolean;
  isFaces: boolean;
  borderColor: string;
}): JSX.CSSProperties {
  if (args.isFaces) {
    return { height: `${args.size}px`, 'min-width': `${args.size}px` };
  }
  if (args.isAvatar) {
    return {
      height: `${args.size}px`,
      'min-width': `${args.size}px`,
      padding: `${ICON_BUTTON_AVATAR_BORDER_WIDTH}px`,
      'background-color': args.borderColor,
      overflow: 'hidden',
    };
  }
  return {
    height: `${args.size}px`,
    width: `${args.size}px`,
    'background-color': args.bg,
  };
}

function pressIconButton(args: {
  props: IconButtonProps;
  cue: ReturnType<typeof useUiCue>;
  tooltip: ReturnType<typeof useTooltipTrigger>;
  timers: ReturnType<typeof useTimers>;
}): void {
  emitCue(args.cue, args.props.cue ?? 'press-secondary');
  args.props.onClick?.();
  const tooltip = args.tooltip;
  if (args.props.flashTooltipOnClick === true && tooltip !== null) {
    tooltip.show();
    args.timers.setTimeout(() => tooltip.hide(), ICON_BUTTON_TOOLTIP_FLASH_MS);
  }
}

function ariaHasPopup(
  value: IconButtonProps['aria-haspopup']
): 'menu' | 'dialog' | 'listbox' | 'true' | undefined {
  return value === true ? 'true' : value;
}

function ariaExpanded(
  value: boolean | undefined
): 'true' | 'false' | undefined {
  if (value === undefined) return undefined;
  return value ? 'true' : 'false';
}

type IconButtonDiscProps = {
  readonly children: JSX.Element;
  readonly size: number;
  readonly isAvatar: boolean;
  readonly isFaces: boolean;
  readonly paintedIcon: boolean;
  readonly bgCss: string;
  readonly bgContrast: string;
  readonly borderColor: string;
  readonly backdrop: string;
};

function IconButtonDisc(props: IconButtonDiscProps): JSX.Element {
  return (
    <div
      class={[
        'box items-center justify-center rounded-full',
        { artMount: props.paintedIcon },
      ]}
      data-component="IconButtonDisc"
      style={discStyle({
        size: props.size,
        bg: props.bgCss,
        isAvatar: props.isAvatar,
        isFaces: props.isFaces,
        borderColor: props.borderColor,
      })}
    >
      <Show when={props.paintedIcon} fallback={props.children}>
        <OnColorProvider
          background={props.bgContrast}
          backdrop={props.backdrop}
        >
          {props.children}
        </OnColorProvider>
      </Show>
    </div>
  );
}

function plateColor(
  background: ColorTokenName | undefined,
  colors: ColorTokens
): string {
  if (background === undefined) return 'transparent';
  return resolveColor(background, colors) ?? background;
}

function plateContrast(
  background: ColorTokenName | undefined,
  palette: ColorTokens
): string {
  if (background === undefined) return 'transparent';
  return resolveColor(background, palette) ?? 'transparent';
}

function IconButtonFace(
  props: IconButtonProps & { tooltipMode: IconButtonTooltipMode }
): JSX.Element {
  const tokens = useThemeTokens();
  const timers = useTimers();
  const tooltip = useTooltipTrigger();
  const cue = useUiCue();
  const label = children(() => props.label);
  const size = (): number => iconButtonEdge(props.size);
  const isAvatar = (): boolean => props.variant === 'avatar';
  const isFaces = (): boolean => props.variant === 'faces';
  const paintedIcon = (): boolean =>
    props.background !== undefined && !isAvatar() && !isFaces();
  const bgCss = (): string => plateColor(props.background, tokens.colors);
  const bgContrast = (): string =>
    plateContrast(props.background, tokens.palette());

  const handleClick = (): void =>
    pressIconButton({ props, cue, tooltip, timers });

  return (
    <SdkButton
      class={[
        `clickable clickableTint ${hitBoxClass()}`,
        {
          'opacity-disabled cursor-not-allowed': props.disabled === true,
        },
      ]}
      {...dataAttrs({
        component: 'IconButton',
        variant: props.variant ?? 'icon',
        ...props.dataSet,
      })}
      type="button"
      onClick={handleClick}
      disabled={props.disabled === true}
      aria-label={resolveAriaLabel(label(), props['aria-label'])}
      aria-haspopup={ariaHasPopup(props['aria-haspopup'])}
      aria-expanded={ariaExpanded(props['aria-expanded'])}
      aria-describedby={
        tooltip !== null && props.tooltipMode !== 'none'
          ? tooltip.id
          : undefined
      }
      style={hitBoxStyle(size())}
    >
      <IconButtonDisc
        size={size()}
        isAvatar={isAvatar()}
        isFaces={isFaces()}
        paintedIcon={paintedIcon()}
        bgCss={bgCss()}
        bgContrast={bgContrast()}
        borderColor={tokens.colors.border}
        backdrop={tokens.palette().background}
      >
        {props.children}
      </IconButtonDisc>
    </SdkButton>
  );
}

/**
 * `IconButton` -- a circular button that renders a single child icon or avatar.
 *
 * The default is the header control: a 40px disc with no plate around a
 * 24px outline icon (pass `size` for dense chrome). `background` puts the
 * icon on a color-token plate (`surfaceMuted` for a secondary control).
 * Hover and press tint the round hit area in 150ms (`.clickableTint`),
 * keyboard focus draws the 2px ring 2px outside it, and `disabled` fades to
 * the disabled opacity.
 *
 * An icon has no visible name, so `label` is a required prop (the type
 * rejects an `IconButton` without one): it names the button for assistive
 * technology, and `aria-label` may override that name with a plain string.
 * By default every
 * button shows a {@link Tooltip} with its `label` on pointer hover only
 * (programmatic focus / modal autofocus never pops a bubble). Pass
 * `tooltip="default"` for hover + keyboard `:focus-visible`, or
 * `tooltip="none"` when a visible caption already labels the control.
 *
 * The `<button>` is the hit target and is never smaller than
 * {@link ICON_BUTTON_MIN_HIT_TARGET} (44px); the visual disc inside is exactly
 * `size` px, so dense chrome keeps its look while touch targets stay legal.
 *
 * `variant="avatar"` draws a border ring via inset padding (so the disc stays
 * exactly `size` tall) and keeps a square hit target via `minWidth`/`height`
 * = `size`. A single face should be sized with
 * {@link iconButtonAvatarContentSize}; wider children (e.g. `AvatarGroup`)
 * expand the button into a pill.
 *
 * @example
 * ```tsx
 * <IconButton label="Close" size={40} onClick={handleClose}>
 *   <XIcon size={18} />
 * </IconButton>
 * ```
 */
export function IconButton(props: IconButtonProps): JSX.Element {
  const tooltipMode = (): IconButtonTooltipMode => props.tooltip ?? 'hover';
  return (
    <Show
      when={tooltipMode() !== 'none'}
      fallback={<IconButtonFace {...props} tooltipMode="none" />}
    >
      <Tooltip
        label={props.label}
        enableFocus={tooltipMode() === 'default'}
        placement={props.tooltipPlacement}
        floating={props.tooltipFloating}
      >
        <IconButtonFace {...props} tooltipMode={tooltipMode()} />
      </Tooltip>
    </Show>
  );
}
