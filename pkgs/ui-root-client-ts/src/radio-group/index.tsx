import { componentId } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  Radio as SdkRadio,
  RadioGroup as SdkRadioGroup,
} from '@ui-sdk/solid/radio';
import { createUniqueId, Show } from 'solid-js';
import { useFormField } from '../form-field/index';
import { spaced } from '../layout-classes';
import { useUiCue } from '../theme-context/index';

export type RadioGroupProps = {
  /** The checked option, or `undefined` when none is. */
  value: string | undefined;
  onValueChange: (value: string) => void;
  /** The `Radio` options. */
  children: JSX.Element;
  /** Disable every option. */
  disabled?: boolean | undefined;
  /** Default `vertical`. */
  orientation?: 'vertical' | 'horizontal' | undefined;
  /** Default: the enclosing `FormField`'s id. */
  id?: string | undefined;
  'aria-label'?: string | undefined;
  /** Default: the enclosing `FormField`'s label. */
  'aria-labelledby'?: string | undefined;
  'aria-describedby'?: string | undefined;
  'aria-invalid'?: boolean | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
};

export type RadioProps = {
  value: string;
  label: string;
  /** Quiet second line, read with the label. */
  description?: string | undefined;
  disabled?: boolean | undefined;
  /** Rendered as `data-testid`. */
  testId?: string | undefined;
};

function radioGroupClass(orientation: RadioGroupProps['orientation']): string {
  return spaced([
    'box gap-ui-xs',
    orientation === 'horizontal' ? 'flex-row flex-wrap' : undefined,
  ]);
}

function radioGroupLabelledBy(
  props: RadioGroupProps,
  field: ReturnType<typeof useFormField>
): string | undefined {
  return (
    props['aria-labelledby'] ??
    (props['aria-label'] === undefined ? field?.labelId : undefined)
  );
}

function radioGroupInvalid(
  props: RadioGroupProps,
  field: ReturnType<typeof useFormField>
): 'true' | undefined {
  return props['aria-invalid'] === true || field?.invalid === true
    ? 'true'
    : undefined;
}

/** Groups related radio options so the user can select one value. */
export function RadioGroup(props: RadioGroupProps): JSX.Element {
  const field = useFormField();
  const cue = useUiCue();
  return (
    <SdkRadioGroup
      class={radioGroupClass(props.orientation)}
      id={props.id ?? field?.id}
      data-testid={props.testId}
      data-component={componentId('RadioGroup')}
      value={props.value ?? null}
      onValueChange={(value) => {
        if (value === null) return;
        cue('choose');
        props.onValueChange(value);
      }}
      disabled={props.disabled === true}
      aria-label={props['aria-label']}
      aria-labelledby={radioGroupLabelledBy(props, field)}
      aria-describedby={props['aria-describedby'] ?? field?.describedBy}
      aria-invalid={radioGroupInvalid(props, field)}
      aria-required={field?.required === true ? 'true' : undefined}
      aria-disabled={props.disabled === true ? 'true' : undefined}
      aria-orientation={props.orientation ?? 'vertical'}
    >
      {props.children}
    </SdkRadioGroup>
  );
}

function RadioMark(props: { checked: boolean }): JSX.Element {
  return (
    <span
      class={spaced([
        'box radioMark wellTrack size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors motion-reduce:transition-none',
        props.checked
          ? 'border-primary-strong bg-tint-subtle'
          : 'border-outline bg-surface-muted',
      ])}
      aria-hidden="true"
    >
      <Show when={props.checked}>
        <span class="box size-2 rounded-full bg-primary-strong" />
      </Show>
    </span>
  );
}

export function Radio(props: RadioProps): JSX.Element {
  const id = `radio-${createUniqueId()}`;
  return (
    <div
      class="box has-disabled:opacity-disabled"
      data-component={componentId('Radio')}
    >
      <SdkRadio
        value={props.value}
        render={(part, state) => (
          <button
            {...part}
            disabled={state.disabled}
            {...(state.disabled ? { tabindex: -1 } : {})}
          />
        )}
        class={spaced([
          'clickable clickableTint flex-row items-center gap-ui-sm rounded-control px-ui-xs min-h-ui-control-md text-start',
          'disabled:cursor-not-allowed',
        ])}
        data-testid={props.testId}
        aria-describedby={
          props.description === undefined ? undefined : `${id}-description`
        }
        disabled={props.disabled === true}
      >
        {(state) => (
          <>
            <RadioMark checked={state.checked} />
            <span class="text textBody text-text">{props.label}</span>
          </>
        )}
      </SdkRadio>
      <Show when={props.description} keyed>
        {(description) => (
          <span class="text textCaption ps-ui-2xl" id={`${id}-description`}>
            {description}
          </span>
        )}
      </Show>
    </div>
  );
}
