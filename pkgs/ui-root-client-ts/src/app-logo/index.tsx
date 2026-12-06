import type { ColorTokenName } from '@pkgs/ui-root-shared-ts/colors-types';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { resolveColor } from '@pkgs/ui-root-shared-ts/resolve-color';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { useThemeTokens } from '../theme-context/index';
import mark from './mark.svg?inline';

export type AppLogoSize = 'sm' | 'md' | 'lg' | 'xl';

const LOGO_PX: Readonly<Record<AppLogoSize, number>> = {
  sm: 20,
  md: 28,
  lg: 32,
  xl: 48,
};

export type AppLogoProps = {
  /** Product wordmark supplied by the host. */
  name: string;
  /** Host-configured artwork. The default is a neutral application mark. */
  markSrc?: string | undefined;
  /** Semantic size of the mark (the wordmark scales proportionally). Defaults to `md`. */
  size?: AppLogoSize | undefined;
  /** Show the mark beside the wordmark. Defaults to true. */
  mark?: boolean | undefined;
  /** Show the wordmark alongside the mark. Defaults to true. */
  wordmark?: boolean | undefined;
  /** Semantic color token for the wordmark. Defaults to text. */
  color?: ColorTokenName | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const WORDMARK_HEIGHT_RATIO = 0.7;

/**
 * `AppLogo` — host-supplied artwork and a product wordmark. The intrinsic
 * brand artwork is a scoped color exception; surrounding chrome stays neutral.
 * Mark-only instances retain the accessible product name; wordmark-only
 * instances (`mark={false}`) show the name alone. This is branding,
 * not a page heading.
 *
 * @example
 * ```tsx
 * <AppLogo name="acme" markSrc="/mark.svg" /> // configured mark + wordmark
 * <AppLogo name="acme" size="xl" />        // larger for splash / hero
 * ```
 */
export function AppLogo(props: AppLogoProps): JSX.Element {
  const tokens = useThemeTokens();
  const size = () => LOGO_PX[props.size ?? 'md'];
  const fill = () =>
    resolveColor(props.color, tokens.colors) ?? tokens.colors.text;
  const fontSize = () => Math.round(size() * WORDMARK_HEIGHT_RATIO);
  return (
    <div
      class="box flex-row items-center"
      {...dataAttrs({ component: 'AppLogo', ...props.dataSet })}
      role="img"
      aria-label={props.name}
      style={{ gap: `${Math.max(1, Math.round(size() / 16)) * 4}px` }}
    >
      <Show when={props.mark !== false}>
        <img
          src={props.markSrc ?? mark}
          width={size()}
          height={size()}
          alt=""
          aria-hidden="true"
        />
      </Show>
      <Show when={props.wordmark !== false}>
        <span
          class="text textTitle"
          style={{
            color: fill(),
            'font-size': `${fontSize()}px`,
            'line-height': `${Math.round(fontSize() * 1.1)}px`,
          }}
        >
          {props.name}
        </span>
      </Show>
    </div>
  );
}
