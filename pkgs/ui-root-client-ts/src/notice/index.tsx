import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { iconSize } from '@pkgs/ui-root-shared-ts/sizes';
import { dynamic, type JSX } from '@solidjs/web';
import { onSettled, Show } from 'solid-js';
import type { IconComponent } from '../create-icon/index';
import { iconPixels } from '../create-icon/index';
import { IconButton } from '../icon-button/index';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  XIcon,
} from '../icons';
import type { UiCue, UiCueChoice } from '../theme-context/index';
import { emitCue, useUiCue } from '../theme-context/index';
import { useClaimAlertDismissal, useInToastStack } from '../toast-stack/index';

export type NoticeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

export type NoticeProps = {
  children: JSX.Element;
  /** Defaults to `neutral`. */
  tone?: NoticeTone | undefined;
  /** Overrides the tone's glyph. */
  icon?: IconComponent | undefined;
  /**
   * The sound a notice plays when it floats in a `ToastStack`; the tone's by
   * default, `none` when the outcome it reports already played its own.
   */
  cue?: UiCueChoice | undefined;
  id?: string | undefined;
  /** Shows a dismiss control; called when it is pressed. */
  onDismiss?: (() => void) | undefined;
  dataSet?: ComponentDataSet | undefined;
};

const DISMISS_SIZE = 'sm';

const TOAST_CUE: Record<NoticeTone, UiCue> = {
  neutral: 'toast',
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'error',
};

function NoticeDismiss(props: { readonly onDismiss: () => void }): JSX.Element {
  const { t } = useLingui();
  return (
    <div class="box shrink-0">
      <IconButton
        onClick={() => props.onDismiss()}
        label={t`Dismiss`}
        aria-label={t`Dismiss`}
        tooltip="none"
        size={DISMISS_SIZE}
        dataSet={{ component: 'NoticeDismiss' }}
      >
        <XIcon size="sm" />
      </IconButton>
    </div>
  );
}

type NoticeToneSpec = {
  readonly surface: string;
  readonly iconColor: string;
  readonly icon: IconComponent;
};

const TONE: Record<NoticeTone, NoticeToneSpec> = {
  neutral: {
    surface: 'bg-surface-muted',
    iconColor: 'textSecondary',
    icon: InfoIcon,
  },
  info: {
    surface: 'bg-info-surface',
    iconColor: 'info',
    icon: InfoIcon,
  },
  success: {
    surface: 'bg-success-surface',
    iconColor: 'success',
    icon: CircleCheckIcon,
  },
  warning: {
    surface: 'bg-warning-surface',
    iconColor: 'warning',
    icon: TriangleAlertIcon,
  },
  error: {
    surface: 'bg-destructive-surface',
    iconColor: 'destructive',
    icon: CircleAlertIcon,
  },
};

const NOTICE_ROLE: Record<NoticeTone, 'alert' | 'status' | undefined> = {
  neutral: undefined,
  info: undefined,
  warning: undefined,
  success: 'status',
  error: 'alert',
};

/**
 * `Notice` -- an inline message block beside the content it is about: a
 * form's error, or a note on how something works.
 *
 * One rounded-control panel, 16 / 12px insets, a 16px glyph on the first
 * line. `neutral` (the default) is a quiet `surface-muted` well with a
 * secondary glyph; every other tone is that status's `*-surface` wash with
 * the glyph and copy in its hue. `tone="error"` is announced
 * (`role="alert"`). Give it an `id` so a field can point at it through
 * `aria-describedby`. `onDismiss` adds a close control at the end of the
 * first line, for a notice the person may put away once they have read it.
 * `tone="success"` confirms an action the person just took and floats as a
 * toast (`useToast().success`); a result never replaces the control that
 * made it, so it is never a block in the page.
 *
 * @example
 * ```tsx
 * <Notice tone="error" id="email-error">{t`Couldn't find your account`}</Notice>
 * <Notice>{t`Changes apply on the next sign-in.`}</Notice>
 * <Notice tone="warning" onDismiss={acknowledge}>{t`Your space wasn't renamed`}</Notice>
 * ```
 */
export function Notice(props: NoticeProps): JSX.Element {
  const cue = useUiCue();
  const inToastStack = useInToastStack();
  onSettled(() => {
    if (inToastStack) {
      emitCue(cue, props.cue ?? TOAST_CUE[props.tone ?? 'neutral']);
    }
  });
  const tone = (): NoticeToneSpec => TONE[props.tone ?? 'neutral'];
  const ToneIcon = dynamic(() => props.icon ?? tone().icon);
  useClaimAlertDismissal(
    () => props.onDismiss !== undefined,
    () => props.onDismiss?.()
  );
  return (
    <div
      id={props.id}
      role={NOTICE_ROLE[props.tone ?? 'neutral']}
      class={[
        'box flex-row items-start gap-3 rounded-control px-4 py-3',
        { [tone().surface]: true },
      ]}
      {...dataAttrs({
        component: 'Notice',
        tone: props.tone ?? 'neutral',
        ...props.dataSet,
      })}
    >
      <div class="box h-5 shrink-0 justify-center">
        <ToneIcon size={iconPixels(iconSize.sm)} color={tone().iconColor} />
      </div>
      <div
        class={[
          'box flex-1 min-w-0 gap-1 textCaption',
          {
            'text-info': props.tone === 'info',
            'text-success': props.tone === 'success',
            'text-warning': props.tone === 'warning',
            'text-destructive': props.tone === 'error',
          },
        ]}
      >
        {props.children}
      </div>
      <Show when={props.onDismiss}>
        {(onDismiss) => <NoticeDismiss onDismiss={onDismiss()} />}
      </Show>
    </div>
  );
}
