import { describe, expect, test } from 'bun:test';
import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import { asLocalized } from '@pkgs/i18n-shared-ts/localized-string';
import { FormField } from '@pkgs/ui-root-client-ts/form-field';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { Textarea } from '@pkgs/ui-root-client-ts/textarea';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { renderUi } from './render';

type Mounted = {
  readonly cues: UiCue[];
  readonly error: (next: string | undefined) => void;
};

function mountField(
  initial: string | undefined,
  field: (error: () => string | undefined) => JSX.Element
): Mounted {
  const [error, setError] = createSignal<string | undefined>(initial);
  const cues: UiCue[] = [];
  renderUi(() => (
    <UiCueProvider value={(cue) => cues.push(cue)}>
      {field(error)}
    </UiCueProvider>
  ));
  flush();
  return {
    cues,
    error: (next) => {
      setError(next);
      flush();
    },
  };
}

const noop = (): void => {};

function localized(text: string | undefined): LocalizedString | undefined {
  return text === undefined ? undefined : asLocalized(text);
}

describe('a form field that turns invalid and valid again', () => {
  test('a form field plays validation-error once when its error appears and validation-success when it is fixed', () => {
    const view = mountField(undefined, (error) => (
      <FormField label="Name" error={error()}>
        {(control) => (
          <TextInput
            id={control.id}
            value=""
            onChangeText={noop}
            invalid={control.invalid}
          />
        )}
      </FormField>
    ));
    view.error('Too short');
    expect(view.cues).toEqual(['validation-error']);
    view.error('Use at least three letters');
    expect(view.cues).toEqual(['validation-error']);
    view.error(undefined);
    expect(view.cues).toEqual(['validation-error', 'validation-success']);
  });
});

describe('a lone control that turns invalid and valid again', () => {
  test('a text input of its own plays them on the same transitions', () => {
    const view = mountField(undefined, (error) => (
      <TextInput value="" onChangeText={noop} error={localized(error())} />
    ));
    view.error('Required');
    view.error('Still required');
    view.error(undefined);
    expect(view.cues).toEqual(['validation-error', 'validation-success']);
  });

  test('a textarea of its own plays them when it turns invalid', () => {
    const [invalid, setInvalid] = createSignal(false);
    const cues: UiCue[] = [];
    renderUi(() => (
      <UiCueProvider value={(cue) => cues.push(cue)}>
        <Textarea value="" onValueChange={noop} invalid={invalid()} />
      </UiCueProvider>
    ));
    setInvalid(true);
    flush();
    setInvalid(false);
    flush();
    expect(cues).toEqual(['validation-error', 'validation-success']);
  });
});

describe('a control inside a form field', () => {
  test('leaves the sound to the field', () => {
    const view = mountField(undefined, (error) => (
      <FormField label="Bio" error={error()}>
        {(control) => (
          <Textarea
            id={control.id}
            value=""
            onValueChange={noop}
            invalid={control.invalid}
          />
        )}
      </FormField>
    ));
    view.error('Too long');
    expect(view.cues).toEqual(['validation-error']);
  });

  test('that is invalid as it first shows plays nothing, then only what changes', () => {
    const view = mountField('Required', (error) => (
      <FormField label="Name" error={error()}>
        {(control) => (
          <TextInput
            id={control.id}
            value=""
            onChangeText={noop}
            invalid={control.invalid}
          />
        )}
      </FormField>
    ));
    expect(view.cues).toEqual([]);
    view.error('Required again');
    expect(view.cues).toEqual([]);
    view.error(undefined);
    expect(view.cues).toEqual(['validation-success']);
  });
});
