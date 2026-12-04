import { expect, test } from 'bun:test';
import { Checkbox } from '@pkgs/ui-root-client-ts/checkbox';
import { Radio, RadioGroup } from '@pkgs/ui-root-client-ts/radio-group';
import { RangeControl } from '@pkgs/ui-root-client-ts/range-control';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { Switch } from '@pkgs/ui-root-client-ts/switch';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { Textarea } from '@pkgs/ui-root-client-ts/textarea';
import { render } from '@solidjs/testing-library';
import { createAgent } from '@ui-sdk/solid/agent';
import { createSignal, untrack } from 'solid-js';

function createFormState() {
  const [name, setName] = createSignal('');
  const [note, setNote] = createSignal('');
  const [privateGame, setPrivateGame] = createSignal(false);
  const [sound, setSound] = createSignal(false);
  const [pace, setPace] = createSignal('normal');
  const [view, setView] = createSignal('list');
  const [volume, setVolume] = createSignal(2);
  return {
    name,
    setName,
    note,
    setNote,
    privateGame,
    setPrivateGame,
    sound,
    setSound,
    pace,
    setPace,
    view,
    setView,
    volume,
    setVolume,
  };
}

type FormState = ReturnType<typeof createFormState>;

function textFields(state: FormState) {
  return (
    <>
      <TextInput
        label="Game name"
        value={state.name()}
        onChangeText={state.setName}
      />
      <Textarea
        aria-label="Description"
        value={state.note()}
        onValueChange={state.setNote}
      />
      <TextInput
        label="Password"
        secureTextEntry
        value="private-password"
        onChangeText={() => undefined}
      />
    </>
  );
}

function choiceFields(state: FormState) {
  return (
    <>
      <Checkbox
        label="Private"
        checked={state.privateGame()}
        onToggle={state.setPrivateGame}
      />
      <Switch
        label="Sound"
        value={state.sound()}
        onValueChange={state.setSound}
      />
      <RadioGroup
        aria-label="Pace"
        value={state.pace()}
        onValueChange={state.setPace}
      >
        <Radio value="normal" label="Normal" />
        <Radio value="fast" label="Quick" />
      </RadioGroup>
      <SegmentedControl
        aria-label="Layout"
        segments={[
          { key: 'list', label: 'List' },
          { key: 'grid', label: 'Tiles' },
        ]}
        selected={state.view()}
        onSelect={state.setView}
      />
    </>
  );
}

function rangeField(state: FormState) {
  return (
    <RangeControl
      label="Volume"
      min={0}
      max={10}
      value={state.volume()}
      onInput={state.setVolume}
    />
  );
}

function readFormState(state: FormState): unknown[] {
  return untrack(() => [
    state.name(),
    state.note(),
    state.privateGame(),
    state.sound(),
    state.pace(),
    state.view(),
    state.volume(),
  ]);
}

test('an agent edits named fields, chooses options and adjusts a native slider', async () => {
  const state = createFormState();
  render(() => (
    <>
      {textFields(state)}
      {choiceFields(state)}
      {rangeField(state)}
    </>
  ));
  const agent = createAgent();
  const snapshot = agent.snapshot();
  expect(JSON.stringify(snapshot)).not.toContain('private-password');
  expect(snapshot.find((entry) => entry.label === 'Password')?.['value']).toBe(
    '[redacted]'
  );
  const result = await agent.act({
    steps: [
      { ref: 'Game name', action: 'setValue', args: ['Match'] },
      { ref: 'Description', action: 'setValue', args: ['Friendly'] },
      { ref: 'Private', action: 'setChecked', args: [true] },
      { ref: 'Sound', action: 'setChecked', args: [true] },
      { ref: 'Pace', action: 'setValue', args: ['Quick'] },
      { ref: 'Layout', action: 'setValue', args: ['Tiles'] },
      { ref: 'Volume', action: 'setValue', args: [7] },
    ],
  });
  expect(result.error?.message).toBeUndefined();
  expect(readFormState(state)).toEqual([
    'Match',
    'Friendly',
    true,
    true,
    'fast',
    'grid',
    7,
  ]);
});
