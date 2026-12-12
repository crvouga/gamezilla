import { dynamic, type JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import type { ButtonPhase } from '../button-face';
import type { IconComponent } from '../create-icon/index';
import { iconPixels } from '../create-icon/index';
import { Spinner } from '../spinner/index';

export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonSizeSpec = {
  minHeight: number;
  iconSize: number;
  iconStrokeWidth: number;
  gapClass: string;
  slotClass: string;
  railClass: string;
  gutterClass: string;
};

export const BUTTON_SIZES: Record<ButtonSize, ButtonSizeSpec> = {
  sm: {
    minHeight: 32,
    iconSize: 16,
    iconStrokeWidth: 2,
    gapClass: 'gap-1',
    slotClass: 'h-4',
    railClass: 'w-4',
    gutterClass: 'px-5',
  },
  md: {
    minHeight: 44,
    iconSize: 20,
    iconStrokeWidth: 2,
    gapClass: 'gap-2',
    slotClass: 'h-5',
    railClass: 'w-5',
    gutterClass: 'px-7',
  },
  lg: {
    minHeight: 52,
    iconSize: 20,
    iconStrokeWidth: 2,
    gapClass: 'gap-2',
    slotClass: 'h-5',
    railClass: 'w-5',
    gutterClass: 'px-7',
  },
};

export type ButtonLabels = {
  title: JSX.Element;
  loadingLabel?: JSX.Element | undefined;
};

export type ButtonContentProps = {
  labels: ButtonLabels;
  phase: ButtonPhase;
  size: ButtonSizeSpec;
  /** Sized leading icon (preferred over `startIcon`). */
  icon?: IconComponent | undefined;
  startIcon?: JSX.Element | undefined;
  endIcon?: JSX.Element | undefined;
};

export function coalesceButtonLabel(
  label: JSX.Element | undefined,
  fallback: JSX.Element
): JSX.Element {
  if (label === undefined || label === null) return fallback;
  if (typeof label === 'string' && label.trim() === '') return fallback;
  return label;
}

function rowClass(): string {
  return 'flex-row items-center justify-center';
}

/**
 * Content sub-components for `Button`: the idle label row and the loading
 * face (with a width lock so a spinner never collapses the button to an
 * icon-only square).
 *
 * Idle / status rows keep the label optically centered: equal side padding
 * reserves space for leading and trailing icons, which are absolutely
 * positioned in those gutters so they do not shift the text.
 */
export function ButtonLabelText(props: { label: JSX.Element }): JSX.Element {
  return <p class="text textBodyBold whitespace-nowrap">{props.label}</p>;
}

function IconSlot(props: { size: ButtonSizeSpec; children: JSX.Element }) {
  return (
    <div class={`box items-center justify-center ${props.size.slotClass}`}>
      {props.children}
    </div>
  );
}

function IconRail(props: {
  side: 'start' | 'end';
  size: ButtonSizeSpec;
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={[
        `box absolute inset-y-0 flex-row items-center justify-center ${props.size.railClass}`,
        {
          'left-0': props.side === 'start',
          'right-0': props.side === 'end',
        },
      ]}
    >
      {props.children}
    </div>
  );
}

function CenteredLabelRow(props: {
  size: ButtonSizeSpec;
  padded: boolean;
  leading?: JSX.Element | undefined;
  trailing?: JSX.Element | undefined;
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class={[`box ${rowClass()}`, { [props.size.gutterClass]: props.padded }]}
    >
      {props.leading}
      {props.children}
      {props.trailing}
    </div>
  );
}

function SizedLeadingIcon(props: ButtonContentProps): JSX.Element {
  const LeadingIcon = dynamic(() => props.icon);
  return (
    <Show when={props.icon}>
      <IconSlot size={props.size}>
        <LeadingIcon
          size={iconPixels(props.size.iconSize)}
          strokeWidth={props.size.iconStrokeWidth}
        />
      </IconSlot>
    </Show>
  );
}

function ButtonIdleContent(props: ButtonContentProps): JSX.Element {
  const hasLeading = (): boolean =>
    props.icon !== undefined || props.startIcon !== undefined;
  const hasTrailing = (): boolean => props.endIcon !== undefined;
  return (
    <div class={`box max-w-full min-w-0 ${rowClass()} ${props.size.gapClass}`}>
      <Show when={hasLeading()}>
        <SizedLeadingIcon {...props} />
        <Show when={props.startIcon !== undefined}>
          <IconSlot size={props.size}>{props.startIcon}</IconSlot>
        </Show>
      </Show>
      <ButtonLabelText label={props.labels.title} />
      <Show when={hasTrailing()}>
        <IconSlot size={props.size}>{props.endIcon}</IconSlot>
      </Show>
    </div>
  );
}

function ButtonLoadingContent(props: {
  size: ButtonSizeSpec;
  label: JSX.Element | undefined;
}): JSX.Element {
  const hasLabel = (): boolean =>
    props.label !== undefined && props.label !== null;
  return (
    <Show
      when={hasLabel()}
      fallback={
        <div class={`box ${rowClass()}`}>
          <Spinner decorative color="current" size="sm" />
        </div>
      }
    >
      <CenteredLabelRow
        size={props.size}
        padded
        leading={
          <IconRail side="start" size={props.size}>
            <Spinner decorative color="current" size="sm" />
          </IconRail>
        }
      >
        <ButtonLabelText label={props.label} />
      </CenteredLabelRow>
    </Show>
  );
}

function ButtonLoadingFace(props: ButtonContentProps): JSX.Element {
  return (
    <div class="box grid max-w-full min-w-0">
      <div
        class={`opacity-0 pointer-events-none box col-start-1 row-start-1 ${rowClass()}`}
        aria-hidden="true"
      >
        <ButtonIdleContent {...props} />
      </div>
      <div class={`box col-start-1 row-start-1 ${rowClass()}`}>
        <ButtonLoadingContent
          size={props.size}
          label={props.labels.loadingLabel}
        />
        <Show when={props.labels.loadingLabel == null}>
          <span class="sr-only">{props.labels.title}</span>
        </Show>
      </div>
    </div>
  );
}

function ButtonReserve(props: {
  size: ButtonSizeSpec;
  label: JSX.Element | undefined;
}): JSX.Element {
  return (
    <Show when={typeof props.label === 'string' ? props.label : undefined}>
      {(label) => (
        <span
          class={`btnReserve text textBodyBold whitespace-nowrap max-w-full ${props.size.gutterClass}`}
          data-reserve={label()}
          aria-hidden="true"
        />
      )}
    </Show>
  );
}

export function ButtonContent(props: ButtonContentProps): JSX.Element {
  const title = createMemo(() => props.labels.title);
  const worked = createMemo(
    (before: boolean | undefined) => before === true || props.phase !== 'idle'
  );
  const phase = createMemo(() => props.phase);
  const face = createMemo(() => ({ title: title(), phase: phase() }));
  return (
    <>
      <Show when={worked()}>
        <ButtonReserve size={props.size} label={props.labels.loadingLabel} />
      </Show>
      <Show when={face()} keyed>
        {(shown) => (
          <ButtonFace
            {...props}
            phase={shown.phase}
            labels={{
              title: shown.title,
              loadingLabel: props.labels.loadingLabel,
            }}
          />
        )}
      </Show>
    </>
  );
}

function ButtonFace(props: ButtonContentProps): JSX.Element {
  return (
    <Show
      when={props.phase === 'idle'}
      fallback={<ButtonLoadingFace {...props} />}
    >
      <ButtonIdleContent {...props} />
    </Show>
  );
}
