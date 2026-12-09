import { ariaBoolean } from '@pkgs/ui-root-shared-ts/aria-boolean';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createMemo, Show } from 'solid-js';
import type {
  ButtonFeedback,
  ButtonIntent,
  ButtonRenderInput,
  ButtonVariant,
} from '../button-face';
import { buttonInteraction } from '../button-face';
import type { ButtonSize, ButtonSizeSpec } from '../button-parts/index';
import { BUTTON_SIZES, ButtonContent } from '../button-parts/index';
import type { IconComponent } from '../create-icon/index';
import { bindElementTargets } from '../element-targets';
import type { FocusTarget } from '../focus';
import { LockIcon } from '../icons';
import type { UiCueChoice } from '../theme-context/index';
import { emitCue, useUiCue } from '../theme-context/index';
import {
  useButtonShortcut,
  useShortcutHintsVisible,
} from '../use-document-shortcuts';

export type ButtonProps = {
  /** The sound cue a press plays; defaults to the intent's press. `none` when the press is announced elsewhere. */
  cue?: UiCueChoice | undefined;
  /** Explanation shown when an agent action needs a person's confirmation. */
  agentConfirm?: string | undefined;
  /** Visible action label; prefer a verb that describes the outcome. */
  title: JSX.Element;
  /** Runs the action. Use a Link for navigation to another route. */
  onClick?: (() => void) | undefined;
  /** Primary action, neutral alternative, or destructive action. */
  intent?: ButtonIntent | undefined;
  /** Solid emphasis, outlined alternative, or quiet ghost treatment. */
  variant?: ButtonVariant | undefined;
  /** Visual size; small buttons retain a 44px hit target. */
  size?: ButtonSize | undefined;
  /**
   * The action waits on an earlier step: a muted face behind a lock glyph.
   * Unlike `disabled` it stays pressable, so pressing it can say what is
   * still missing (a Publish before the draft passes its check).
   */
  locked?: boolean | undefined;
  /** Prevent activation when the action is unavailable. */
  disabled?: boolean | undefined;
  /** Show progress and prevent duplicate activation while work is pending. */
  loading?: boolean | undefined;
  /** Mutation phase; overrides `loading`. See `useMutationButton`. */
  feedback?: ButtonFeedback | undefined;
  /** Action-specific progress text, such as Saving. */
  loadingLabel?: JSX.Element | undefined;
  /** Confirm the completed outcome inline. */
  successLabel?: JSX.Element | undefined;
  /** Explain a failed action alongside its retry affordance. */
  errorLabel?: JSX.Element | undefined;
  /** Click handler while `feedback === 'error'`. Falls back to `onClick`. */
  onRetry?: (() => void) | undefined;
  /** Leading icon, sized/weighted by `size`. */
  icon?: IconComponent | undefined;
  /** Arbitrary leading node (caller-sized). */
  startIcon?: JSX.Element | undefined;
  /** Arbitrary trailing node (caller-sized). */
  endIcon?: JSX.Element | undefined;
  /**
   * Flex weight inside a row, or `content`: share the row's spare room but
   * never be narrower than the label, wrapping to the next line first.
   */
  flex?: number | 'content' | undefined;
  /** Stretch to the container width. */
  fullWidth?: boolean | undefined;
  /** Form semantics. Defaults to `button`. */
  type?: 'button' | 'submit' | 'reset' | undefined;
  /**
   * Submitted with the form as `name=value` when this button submits it —
   * how a form with several submit buttons tells them apart (and how the
   * decision survives without JavaScript).
   */
  name?: string | undefined;
  value?: string | undefined;
  'aria-label'?: string | undefined;
  /** A toggle: whether it is on. Colour never carries that alone. */
  'aria-pressed'?: boolean | undefined;
  /** The one of a set that is chosen now (the move being looked at). */
  'aria-current'?: boolean | undefined;
  /** A disclosure: whether what it shows is open. */
  'aria-expanded'?: boolean | undefined;
  /** It opens a menu or a dialog (a menu button's or a sheet's trigger). */
  'aria-haspopup'?: 'menu' | 'dialog' | undefined;
  /** Accessible keyboard shortcut description; defaults to `keyHint` when set. */
  'aria-keyshortcuts'?: string | undefined;
  /** Colocated keycap shown while a modifier key (Meta/Alt/Control) is held on keyboard-capable devices (e.g. `'Z'`, `'R'`). */
  keyHint?: string | undefined;
  /** Document-level keyboard shortcuts that activate this button when enabled. */
  shortcuts?: readonly string[] | undefined;
  /** Allow held-key repeat when activating via `shortcuts` (e.g. Undo/Redo). */
  shortcutRepeat?: boolean | undefined;
  /** Externally driven active/pressed visual state (distinct from toggle `aria-pressed`). */
  pressed?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  /** From `createFocusTarget()`: lets the screen move focus to this button. */
  focusTarget?: FocusTarget | undefined;
};

function ButtonKeyHint(props: { readonly label: string }): JSX.Element {
  const visible = useShortcutHintsVisible();
  return (
    <Show when={visible()}>
      <kbd class="btnKeyHint" aria-hidden="true" data-key-hint={props.label} />
    </Show>
  );
}

function buttonFlexStyle(
  flex: ButtonProps['flex']
): JSX.CSSProperties | undefined {
  return typeof flex === 'number' && flex !== 1
    ? { flex: String(flex) }
    : undefined;
}

function leadingButtonIcon(source: ButtonProps): IconComponent | undefined {
  if (source.icon !== undefined) return source.icon;
  return source.locked === true && source.startIcon === undefined
    ? LockIcon
    : undefined;
}

function buttonDataSet(
  source: ButtonProps,
  state: ReturnType<typeof buttonInteraction>
) {
  return dataAttrs({
    component: 'Button',
    intent: source.intent ?? 'primary',
    variant: source.variant ?? 'solid',
    size: source.size ?? 'md',
    phase: state.phase,
    face: state.face,
    ...source.dataSet,
  });
}

function useButtonPressed(
  source: ButtonProps,
  interactive: () => boolean,
  element: () => HTMLElement | undefined,
  onTrigger: () => void
): () => boolean {
  const shortcutPressed = useButtonShortcut({
    enabled: interactive,
    keys: () => source.shortcuts,
    repeat: () => source.shortcutRepeat === true,
    element,
    onTrigger,
  });
  return () => source.pressed === true || shortcutPressed();
}

function buttonClass(args: {
  flex: number | 'content' | undefined;
  fullWidth: boolean;
}): string {
  return [
    'hitTarget max-w-full flex-row items-center justify-center select-none',
    args.fullWidth && 'self-stretch w-full',
    args.flex === 1 && 'flex-1',
    args.flex === 'content' && 'flex-auto',
  ]
    .filter(Boolean)
    .join(' ');
}

function buttonRenderInput(source: ButtonProps): ButtonRenderInput {
  return {
    intent: source.intent,
    variant: source.variant,
    locked: source.locked,
    disabled: source.disabled,
    loading: source.loading,
    feedback: source.feedback,
    onClick: source.onClick,
    onRetry: source.onRetry,
    cue: source.cue,
  };
}

function buttonLabels(props: ButtonProps) {
  return {
    get title() {
      return props.title;
    },
    get loadingLabel() {
      return props.loadingLabel;
    },
    get successLabel() {
      return props.successLabel;
    },
    get errorLabel() {
      return props.errorLabel;
    },
  };
}

/**
 * Run an action in the current view, such as saving a form or confirming a
 * choice. Use Link for navigation to another route.
 *
 * Filled primary actions have a recessed lower edge that flattens on press.
 * Use a neutral button for alternatives and a danger face for confirmations.
 * Keyboard focus draws the shared ring outside the control.
 * `disabled` greys the face; `loading` / `feedback` drive the inline
 * mutation faces (spinner, check, retry) -- pair with `useMutationButton`.
 * A `size="sm"` button is 32px tall but keeps a 44px hit area.
 *
 * @summary Run an action in the current view
 *
 * @example
 * ```tsx
 * <Button title="Save" onClick={save} />
 * <Button title="Cancel" intent="neutral" onClick={cancel} />
 * <Button title="Delete" intent="danger" variant="outline" icon={Trash2Icon} onClick={del} />
 * ```
 */
export function Button(props: ButtonProps): JSX.Element {
  const cue = useUiCue();
  const targetRef = bindElementTargets(props);
  let buttonEl: HTMLElement | undefined;
  const spec = (): ButtonSizeSpec => BUTTON_SIZES[props.size ?? 'md'];
  const state = createMemo(() => buttonInteraction(buttonRenderInput(props)));
  const activate = (): void => {
    emitCue(cue, state().pressCue);
    state().handleClick?.();
  };
  const pressed = useButtonPressed(
    props,
    () => !state().nonInteractive && state().handleClick !== undefined,
    () => buttonEl,
    activate
  );
  return (
    <SdkButton
      ref={(element) => {
        buttonEl = element;
        targetRef(element);
      }}
      class={`clickable clickableTint btn ${buttonClass({
        flex: props.flex,
        fullWidth: props.fullWidth === true,
      })}`}
      {...buttonDataSet(props, state())}
      type={props.type ?? 'button'}
      data-agent-confirm={props.agentConfirm}
      data-pressed={pressed() ? 'true' : undefined}
      name={props.name}
      value={props.value}
      onClick={activate}
      disabled={state().nonInteractive}
      aria-busy={state().phase === 'loading' ? 'true' : undefined}
      aria-label={props['aria-label']}
      aria-pressed={ariaBoolean(props['aria-pressed'])}
      aria-current={ariaBoolean(props['aria-current'])}
      aria-expanded={ariaBoolean(props['aria-expanded'])}
      aria-haspopup={props['aria-haspopup']}
      aria-keyshortcuts={props['aria-keyshortcuts'] ?? props.keyHint}
      style={() => buttonFlexStyle(props.flex)}
    >
      <span class="box shrink min-w-0 flex-row items-center justify-center overflow-hidden">
        <ButtonContent
          labels={buttonLabels(props)}
          phase={state().phase}
          size={spec()}
          icon={leadingButtonIcon(props)}
          startIcon={props.startIcon}
          endIcon={props.endIcon}
        />
      </span>
      <Show when={state().phase === 'idle' ? props.keyHint : undefined}>
        {(hint) => <ButtonKeyHint label={hint()} />}
      </Show>
    </SdkButton>
  );
}
