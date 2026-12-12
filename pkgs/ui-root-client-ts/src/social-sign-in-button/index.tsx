import { Button as SdkButton } from '@ui-sdk/solid/button';
import './google-font.css';

import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { BrandIcon } from '../brand-icon/index';
import type {
  SocialButtonPalette,
  SocialProviderSpec,
  SocialSignInButtonAction,
  SocialSignInProvider,
} from '../social-provider-config/index';
import { SOCIAL_PROVIDER_SPECS } from '../social-provider-config/index';
import { Spinner } from '../spinner/index';
import { useThemeTokens, useUiCue } from '../theme-context/index';

export type SocialSignInButtonProps = {
  provider: SocialSignInProvider;
  onClick: () => void;
  /** Call-to-action variant. Drives the default label. Defaults to `"continue"`. */
  action?: SocialSignInButtonAction | undefined;
  /** Override the rendered label (for localization). */
  label?: JSX.Element | undefined;
  /** Override the rendered loading label. */
  loadingLabel?: JSX.Element | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Extra description for assistive tech. */
  'aria-describedby'?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const FONT_SIZE = 14;
const LINE_HEIGHT = 20;
const FONT_WEIGHT = '500' as const;
const FONT_FAMILY = '"Google Sans", system-ui, sans-serif';

const PADDING_LEFT = 12;
const ICON_GAP = 10;
const PADDING_RIGHT = 12;

export const SOCIAL_BUTTON_HEIGHT = 40;
const ICON_SIZE = 20;
const PROVIDERS_ROOM_PX = 96;
const STROKE_WIDTH = 1;

const RECTANGULAR_RADIUS = 4;

function buttonStyle(args: {
  palette: SocialButtonPalette;
}): JSX.CSSProperties {
  return {
    height: `${SOCIAL_BUTTON_HEIGHT}px`,
    'border-radius': `${RECTANGULAR_RADIUS}px`,
    'padding-left': `${PADDING_LEFT}px`,
    'padding-right': `${PADDING_RIGHT}px`,
    'background-color': args.palette.fill,
    'border-width': `${args.palette.stroke !== null ? STROKE_WIDTH : 0}px`,
    'border-style': 'solid',
    'border-color': args.palette.stroke ?? 'transparent',
  };
}

function LeadingSlot(props: {
  spec: SocialProviderSpec;
  palette: SocialButtonPalette;
  loading: boolean;
}): JSX.Element {
  return (
    <div
      class="box items-center justify-center"
      style={{
        width: `${ICON_SIZE}px`,
        height: `${ICON_SIZE}px`,
        'margin-right': `${ICON_GAP}px`,
        color: props.palette.font,
      }}
    >
      <Show
        when={props.loading}
        fallback={<BrandIcon name={props.spec.brandIcon} size="md" />}
      >
        <Spinner decorative size="sm" color="current" />
      </Show>
    </div>
  );
}

/**
 * `SocialSignInButton` -- branded sign-in button for third-party identity providers.
 *
 * Google and Apple use their official marks, colors and button metrics.
 * The development provider uses the shared surface and text roles.
 *
 * @example
 * ```tsx
 * <SocialSignInButton provider="google" onClick={signIn} />
 * ```
 */
export function SocialSignInButton(
  props: SocialSignInButtonProps
): JSX.Element {
  const { i18n } = useLingui();
  const cue = useUiCue();
  const tokens = useThemeTokens();
  const spec = (): SocialProviderSpec => SOCIAL_PROVIDER_SPECS[props.provider];
  const palette = (): SocialButtonPalette =>
    spec().palette[tokens.colorScheme()];
  const loading = (): boolean => props.loading === true;
  const isDisabled = (): boolean => loading() || props.disabled === true;
  const defaultLabel = (): string =>
    i18n()._(spec().defaultLabels[props.action ?? 'continue']);
  const visibleLabel = (): JSX.Element =>
    loading()
      ? (props.loadingLabel ?? i18n()._(spec().loadingLabel))
      : (props.label ?? defaultLabel());

  return (
    <SdkButton
      class={[
        'clickable clickableOpacity flex-row items-center justify-center',
        { 'opacity-disabled': isDisabled() },
      ]}
      {...dataAttrs({
        component: 'SocialSignInButton',
        provider: props.provider,
        ...props.dataSet,
      })}
      type="button"
      onClick={() => {
        cue('press-primary');
        props.onClick();
      }}
      disabled={isDisabled()}
      aria-label={defaultLabel()}
      aria-busy={loading() ? 'true' : undefined}
      aria-describedby={props['aria-describedby']}
      style={buttonStyle({ palette: palette() })}
    >
      <LeadingSlot spec={spec()} palette={palette()} loading={loading()} />
      <p
        class="text whitespace-nowrap"
        style={{
          'font-size': `${FONT_SIZE}px`,
          'line-height': `${LINE_HEIGHT}px`,
          'font-weight': FONT_WEIGHT,
          color: palette().font,
          'font-family':
            props.provider === 'google' ? FONT_FAMILY : 'var(--ui-font-sans)',
        }}
      >
        {visibleLabel()}
      </p>
    </SdkButton>
  );
}

/** Holds the room of two provider buttons, so a dialog waiting for them keeps its size. */
export function SocialSignInRoom(props: {
  waiting: boolean;
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={['box gap-ui-sm', { 'justify-center': props.waiting }]}
      style={{
        'min-height': `${PROVIDERS_ROOM_PX}px`,
        height: props.waiting ? `${PROVIDERS_ROOM_PX}px` : undefined,
      }}
      data-component="SocialSignInRoom"
    >
      {props.children}
    </div>
  );
}
