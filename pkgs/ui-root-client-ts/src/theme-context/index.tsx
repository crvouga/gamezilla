import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import type { BreakpointName } from '@pkgs/ui-root-shared-ts/breakpoints';
import { getBreakpoint } from '@pkgs/ui-root-shared-ts/breakpoints';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorTokens } from '@pkgs/ui-root-shared-ts/colors-types';
import { CSS_VAR_COLORS } from '@pkgs/ui-root-shared-ts/css-vars';
import type { FontStacks } from '@pkgs/ui-root-shared-ts/fonts';
import { fonts } from '@pkgs/ui-root-shared-ts/fonts';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  type ParentProps,
  untrack,
  useContext,
} from 'solid-js';
import { observeElementResize } from '../observe-element-resize';

export const UI_CUES = [
  'press',
  'press-primary',
  'press-secondary',
  'press-destructive',
  'tab',
  'forward',
  'back',
  'page-forward',
  'page-back',
  'modal-open',
  'modal-close',
  'menu-open',
  'expand',
  'collapse',
  'pick',
  'choose',
  'toggle-on',
  'toggle-off',
  'check-on',
  'check-off',
  'tick',
  'commit',
  'step-up',
  'step-down',
  'picker-open',
  'picker-select',
  'validation-error',
  'validation-success',
  'success',
  'error',
  'warning',
  'info',
  'confirm',
  'cancel',
  'retry',
  'toast',
  'copy',
  'delete',
  'drop-accepted',
  'drop-rejected',
  'archive',
  'space-joined',
  'space-left',
  'friend-request-sent',
  'friend-request-accepted',
  'friend-request-declined',
  'notification',
  'connection-lost',
  'connection-restored',
  'space-person-joined',
  'space-person-left',
] as const;

/**
 * What just happened, in the table's own words. A component names the
 * moment; the app's sound theme decides what that moment sounds like, so no
 * screen ever picks a sound. Hover, focus and typing have no cue on purpose.
 */
export type UiCue = (typeof UI_CUES)[number];

/** Plays the sound the theme gives a cue; silent when no theme is mounted. */
export type UiCuePort = (cue: UiCue) => void;

const UI_CUE_SET: ReadonlySet<string> = new Set(UI_CUES);

export function isUiCue(value: unknown): value is UiCue {
  return typeof value === 'string' && UI_CUE_SET.has(value);
}

const UiCueContext = defineContext<UiCuePort>('UiCue');

export const UiCueProvider: (
  props: ParentProps<{ readonly value: UiCuePort }>
) => JSX.Element = UiCueContext.Provider;

export type UiCueChoice = UiCue | 'none';

export function emitCue(port: UiCuePort, choice: UiCueChoice): void {
  if (choice !== 'none') port(choice);
}

const silentCue: UiCuePort = () => undefined;

/**
 * The cue port of the surrounding sound theme, or a silent one when the tree
 * has none (stories, tests, embedded previews).
 */
export function useUiCue(): UiCuePort {
  return UiCueContext.useOptional() ?? silentCue;
}

export function useValidationCue(invalid: Accessor<boolean>): void {
  const cue = useUiCue();
  createEffect(invalid, (now, was) => {
    if (was === undefined || now === was) return;
    cue(now ? 'validation-error' : 'validation-success');
  });
}

export type ThemeLayout = {
  width: number;
  height: number;
};

export type ThemeTokens = {
  colors: ColorTokens;
  palette: ColorTokens;
  fonts: FontStacks;
};

export type ThemeLayoutValue = {
  layout: Accessor<ThemeLayout>;
  breakpoint: Accessor<BreakpointName>;
};

export type Theme = ThemeTokens & ThemeLayoutValue;

const ThemeTokensContext = createContext<ThemeTokens | null>(null);
const ThemeLayoutContext = createContext<ThemeLayoutValue>();
const ThemeHostContext = createContext<Accessor<HTMLElement | undefined>>(
  () => undefined
);

export type ThemeProviderProps = {
  /** An injected device preference; browser CSS also follows the system preference. */
  reducedMotion?: boolean;
  /** Keep overlay roots transparent while retaining theme tokens. */
  transparent?: boolean;
  /**
   * Fixed host size for environments without layout (tests). When omitted the
   * host is measured with `ResizeObserver`.
   */
  fixedLayout?: ThemeLayout;
  children: JSX.Element;
};

function createHostLayout(
  host: () => HTMLElement | undefined,
  fixed: ThemeLayout | undefined
): Accessor<ThemeLayout> {
  const [layout, setLayout] = createSignal<ThemeLayout>(
    fixed ?? { width: 0, height: 0 }
  );
  if (fixed !== undefined || typeof ResizeObserver === 'undefined') {
    return layout;
  }
  createEffect(host, (el) => {
    if (el === undefined) return undefined;
    const apply = (): void => {
      const rect = el.getBoundingClientRect();
      const next = { width: rect.width, height: rect.height };
      setLayout((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next
      );
    };
    apply();
    return observeElementResize(el, apply);
  });
  return layout;
}

/**
 * Supply production design tokens and responsive layout context to a component tree.
 * @summary Provide theme tokens and responsive layout context
 */
export function ThemeProvider(props: ThemeProviderProps): JSX.Element {
  const fixed = untrack(() => ({ layout: props.fixedLayout }));

  const tokens: ThemeTokens = {
    colors: CSS_VAR_COLORS,
    palette: COLOR_PALETTE,
    fonts,
  };

  const [host, setHost] = createSignal<HTMLElement>();
  const layout = createHostLayout(host, fixed.layout);
  const breakpoint = createMemo(() => getBreakpoint(layout().width));
  const layoutValue: ThemeLayoutValue = { layout, breakpoint };

  return (
    <ThemeTokensContext value={tokens}>
      <ThemeLayoutContext value={layoutValue}>
        <ThemeHostContext value={host}>
          <div
            ref={setHost}
            class={[
              'themeHost',
              {
                'bg-transparent': props.transparent === true,
                'bg-none': props.transparent === true,
              },
            ]}
            data-reduced-motion={
              props.reducedMotion === true ? 'true' : undefined
            }
            data-component="ThemeProvider"
          >
            {props.children}
          </div>
        </ThemeHostContext>
      </ThemeLayoutContext>
    </ThemeTokensContext>
  );
}

export function useThemeTokens(): ThemeTokens {
  const ctx = useContext(ThemeTokensContext);
  if (ctx === null) {
    throw new Error(
      'ThemeTokens: provider missing — wrap the tree with ThemeProvider'
    );
  }
  return ctx;
}

export function useThemeLayout(): ThemeLayoutValue {
  return useContext(ThemeLayoutContext);
}

export function useThemeHost(): Accessor<HTMLElement | undefined> {
  return useContext(ThemeHostContext);
}

export function useTheme(): Theme {
  return { ...useThemeTokens(), ...useThemeLayout() };
}
