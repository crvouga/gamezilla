import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createEffect, createSignal, Show } from 'solid-js';
import { CircleCheckIcon, CopyIcon } from '../icons';
import { useUiCue } from '../theme-context/index';

export const DEFAULT_COPIED_RESET_MS = 2000;
const ICON_SIZE = 'lg';

export type ClipboardCopy = (text: string) => Promise<void>;

export type CopyToClipboardFieldProps = {
  /** String written to the clipboard on click. */
  value: string;
  /** Clipboard sink (injected from the composition root). */
  copy: ClipboardCopy;
  /** Optional label above the field (same role as TextInput `label`). */
  label?: JSX.Element | undefined;
  /** Shown below the field when idle (hidden while `copiedLabel` is showing). */
  helperText?: LocalizedString | undefined;
  /** Shown briefly after a successful copy. */
  copiedLabel?: LocalizedString | undefined;
  /** How long to show `copiedLabel` before returning to helper/idle. */
  copiedResetMs?: number | undefined;
  /** When true, the value is user-selectable as well as copy-on-click. */
  selectable?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  /** `data-*` for the button that copies. */
  triggerDataSet?: ComponentDataSet | undefined;
};

function CopyTrigger(props: {
  value: string;
  copied: boolean;
  ariaLabel: string;
  selectable: boolean | undefined;
  triggerDataSet: ComponentDataSet | undefined;
  onCopy: () => void;
}): JSX.Element {
  return (
    <SdkButton
      class="clickable clickableTint flex-row items-center gap-2 border border-outline rounded-control bg-surface-muted py-3 px-3 text-left"
      data-copied={String(props.copied)}
      {...dataAttrs({
        component: 'CopyToClipboardTrigger',
        ...props.triggerDataSet,
      })}
      type="button"
      aria-label={props.ariaLabel}
      onClick={() => {
        props.onCopy();
      }}
    >
      <div class="box flex-1 min-w-0">
        <p
          class={[
            'text',
            {
              'select-none': props.selectable === false,
              'select-text': props.selectable !== false,
            },
          ]}
        >
          {props.value}
        </p>
      </div>
      <div class="box items-center justify-center">
        <Show when={props.copied} fallback={<CopyIcon size={ICON_SIZE} />}>
          <CircleCheckIcon size={ICON_SIZE} tone="tint" />
        </Show>
      </div>
    </SdkButton>
  );
}

function CopyStatus(props: {
  copied: boolean;
  copiedLabel: LocalizedString;
  helperText: LocalizedString | undefined;
}): JSX.Element {
  return (
    <div class="box min-h-5" role="status" aria-live="polite">
      <Show
        when={props.copied}
        fallback={
          <Show when={props.helperText !== undefined}>
            <p class="text textCaption">{props.helperText}</p>
          </Show>
        }
      >
        <p class="text textCaption">{props.copiedLabel}</p>
      </Show>
    </div>
  );
}

/**
 * Read-only "text field" that copies `value` to the clipboard when clicked.
 * The clipboard sink is injected (`copy` prop) — never a bare
 * `navigator.clipboard`. Copy / check icons swap instantly on success; the
 * optional helper line shows "Copied" feedback then resets on the injected
 * timers.
 */
export function CopyToClipboardField(
  props: CopyToClipboardFieldProps
): JSX.Element {
  const { t } = useLingui();
  const timers = useTimers();
  const cue = useUiCue();

  const [copied, setCopied] = createSignal(false);
  const copiedLabel = (): LocalizedString =>
    props.copiedLabel ?? t`Copied to clipboard`;

  createEffect(
    () =>
      copied() ? (props.copiedResetMs ?? DEFAULT_COPIED_RESET_MS) : undefined,
    (resetMs) => {
      if (resetMs === undefined) return undefined;
      const id = timers.setTimeout(() => setCopied(false), resetMs);
      return () => timers.clearTimeout(id);
    }
  );

  const onCopy = async (): Promise<void> => {
    try {
      await props.copy(props.value);
    } catch {
      return;
    }
    cue('copy');
    setCopied(true);
  };

  return (
    <div
      class="box gap-1"
      {...dataAttrs({ component: 'CopyToClipboardField', ...props.dataSet })}
    >
      <Show when={props.label !== undefined}>
        <label class="text textLabel">{props.label}</label>
      </Show>
      <CopyTrigger
        value={props.value}
        copied={copied()}
        ariaLabel={copied() ? copiedLabel() : t`Copy to clipboard`}
        selectable={props.selectable}
        triggerDataSet={props.triggerDataSet}
        onCopy={() => void onCopy()}
      />
      <CopyStatus
        copied={copied()}
        copiedLabel={copiedLabel()}
        helperText={props.helperText}
      />
    </div>
  );
}
