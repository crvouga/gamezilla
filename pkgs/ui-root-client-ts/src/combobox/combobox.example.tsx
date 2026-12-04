import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Combobox } from '@pkgs/ui-root-client-ts/combobox';
import type { JSX } from '@solidjs/web';
import type { Accessor, Setter } from 'solid-js';
import { createSignal } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

const FRUITS = [
  { label: 'Apple', value: 'apple', searchText: 'apple' },
  { label: 'Banana', value: 'banana', searchText: 'banana' },
  { label: 'Cherry', value: 'cherry', searchText: 'cherry' },
  { label: 'Durian', value: 'durian', searchText: 'durian' },
  { label: 'Elderberry', value: 'elderberry', searchText: 'elderberry' },
];

function SelectionExamples(props: {
  fruit: Accessor<string | null>;
  setFruit: Setter<string | null>;
}): JSX.Element {
  const { t } = useLingui();
  const [fruits, setFruits] = createSignal<string[]>([]);
  return (
    <>
      <Combobox
        label="Favorite fruit"
        options={FRUITS}
        value={props.fruit()}
        onValueChange={props.setFruit}
        placeholder={t`Pick a fruit…`}
        searchPlaceholder={t`Filter fruits…`}
        emptyMessage="No matching fruits"
      />

      <Combobox
        label="Favorite fruits (multi)"
        selectionMode="multiple"
        options={FRUITS}
        value={fruits()}
        onValueChange={setFruits}
        placeholder={t`Pick fruits…`}
        searchPlaceholder={t`Filter fruits…`}
        emptyMessage="No matching fruits"
      />
      <p class="text textCaption">
        {fruits().length === 0
          ? 'No fruits selected'
          : `Selected: ${fruits().join(', ')}`}
      </p>
    </>
  );
}

function StatusExamples(props: {
  fruit: Accessor<string | null>;
  setFruit: Setter<string | null>;
}): JSX.Element {
  return (
    <>
      <Combobox
        label="Disabled"
        options={FRUITS}
        value={props.fruit()}
        onValueChange={props.setFruit}
        disabled
      />

      <p class="text textCaption text-text-secondary">
        {'Open these to see in-surface status (trigger stays enabled):'}
      </p>

      <Combobox
        label="Loading"
        options={FRUITS}
        value={props.fruit()}
        onValueChange={props.setFruit}
        loading
        emptyMessage="No matching fruits"
      />

      <Combobox
        label="Error"
        options={FRUITS}
        value={props.fruit()}
        onValueChange={props.setFruit}
        error="User search failed (503): Service Unavailable"
        emptyMessage="No matching fruits"
      />
    </>
  );
}

export default function ComboboxExample(): JSX.Element {
  const [fruit, setFruit] = createSignal<string | null>(null);
  return (
    <ExampleRoot>
      <div class="box flex-col gap-3">
        <SelectionExamples fruit={fruit} setFruit={setFruit} />
        <StatusExamples fruit={fruit} setFruit={setFruit} />
      </div>
    </ExampleRoot>
  );
}
