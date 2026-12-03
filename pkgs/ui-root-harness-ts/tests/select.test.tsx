import { describe, expect, mock, test } from 'bun:test';
import { asLocalized } from '@pkgs/i18n-shared-ts/localized-string';
import { PickerSection } from '@pkgs/ui-root-client-ts/picker-section';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import {
  filterSelectOptions,
  isTypeAheadKey,
  nextSelectOptionIndex,
  selectOptionText,
  typeAheadIndex,
} from '@pkgs/ui-root-shared-ts/select-logic';
import type { SelectOption } from '@pkgs/ui-root-shared-ts/select-types';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { mustQuery, renderUi } from './render';

const FRUIT: SelectOption[] = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry', disabled: true },
  { value: 'date', label: 'Date' },
];

function Harness(props: {
  initial?: string;
  onChange?: (v: string) => void;
  searchable?: boolean;
  label?: string;
}): JSX.Element {
  const [value, setValue] = createSignal(props.initial ?? 'banana');
  return (
    <SurfaceStackProvider>
      <Select
        label={props.label ?? 'Fruit'}
        options={FRUIT}
        value={value()}
        onValueChange={(next) => {
          setValue(next);
          props.onChange?.(next);
        }}
        searchable={props.searchable}
      />
    </SurfaceStackProvider>
  );
}

describe('select logic', () => {
  test('selectOptionText prefers searchText, then string label; JSX labels are opaque', () => {
    expect(selectOptionText({ value: 'a', label: 'Apple' })).toBe('Apple');
    expect(
      selectOptionText({ value: 'a', label: 'Apple', searchText: 'Fuji' })
    ).toBe('Fuji');
    expect(selectOptionText({ value: 42, label: <b>x</b> })).toBe('');
    expect(
      filterSelectOptions([{ value: 42, label: <b>x</b> }], 'zzz')
    ).toHaveLength(1);
  });

  test('filterSelectOptions is case-insensitive and keeps everything on empty query', () => {
    expect(filterSelectOptions(FRUIT, '')).toHaveLength(4);
    expect(filterSelectOptions(FRUIT, 'AN').map((o) => o.value)).toEqual([
      'banana',
    ]);
    expect(filterSelectOptions(FRUIT, 'zzz')).toEqual([]);
  });

  test('nextSelectOptionIndex wraps arrows and jumps Home / End', () => {
    const count = 3;
    expect(nextSelectOptionIndex({ key: 'ArrowDown', current: 2, count })).toBe(
      0
    );
    expect(nextSelectOptionIndex({ key: 'ArrowUp', current: 0, count })).toBe(
      2
    );
    expect(nextSelectOptionIndex({ key: 'Home', current: 2, count })).toBe(0);
    expect(nextSelectOptionIndex({ key: 'End', current: 0, count })).toBe(2);
    expect(nextSelectOptionIndex({ key: 'a', current: 0, count })).toBeNull();
    expect(
      nextSelectOptionIndex({ key: 'ArrowDown', current: 0, count: 0 })
    ).toBeNull();
  });

  test('type-ahead matches prefixes and cycles on repeated letters', () => {
    const texts = ['Apple', 'Banana', 'Blueberry', 'Cherry'];
    expect(isTypeAheadKey('b')).toBe(true);
    expect(isTypeAheadKey('Enter')).toBe(false);
    expect(typeAheadIndex(texts, 'b', 0)).toBe(1);
    expect(typeAheadIndex(texts, 'bb', 1)).toBe(2);
    expect(typeAheadIndex(texts, 'bl', -1)).toBe(2);
    expect(typeAheadIndex(texts, 'zz', 0)).toBeNull();
  });
});

describe('PickerSection', () => {
  test('renders label, description and children in a section', () => {
    renderUi(() => (
      <PickerSection label="Theme" description="Pick a look">
        <p class="text">{'child'}</p>
      </PickerSection>
    ));
    const section = mustQuery('[data-component="PickerSection"]');
    expect(section.tagName).toBe('SECTION');
    expect(screen.getByText('Theme')).toBeInTheDocument();
    expect(screen.getByText('Pick a look')).toBeInTheDocument();
    expect(screen.getByText('child')).toBeInTheDocument();
  });
});

describe('Select', () => {
  test('the ship picker opens after the mouse press completes on a phone', () => {
    // regression: battleship-picker-scrim-intercepts-click
    const [ship, chooseShip] = createSignal('carrier');
    renderUi(
      () => (
        <SurfaceStackProvider>
          <Select
            label="Ship to place"
            value={ship()}
            onValueChange={chooseShip}
            options={[
              { value: 'carrier', label: 'Carrier' },
              { value: 'destroyer', label: 'Destroyer' },
            ]}
          />
        </SurfaceStackProvider>
      ),
      { width: 390, height: 757 }
    );
    const trigger = screen.getByRole('button', { name: 'Ship to place' });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.pointerUp(trigger, { button: 0, pointerType: 'mouse' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('option', { name: 'Destroyer' }));
    expect(trigger).toHaveTextContent('Destroyer');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  test('trigger shows the selected label and listbox popup semantics', () => {
    renderUi(() => <Harness />);
    const trigger = screen.getByRole('button', { name: 'Fruit' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('Banana');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  // regression: select-trigger-heavy-fill
});

describe('Select', () => {
  test('trigger reads as a field: the TextInput host, body value, icon chevron', () => {
    renderUi(() => <Harness />);
    const trigger = screen.getByRole('button', { name: 'Fruit' });
    expect(trigger.className).toMatch(/\binput\b/);
    expect(trigger.className).toMatch(/\bmin-h-11\b/);
    expect(trigger.className).not.toMatch(/bg-surface-muted|border-outline/);
    const value = screen.getByText('Banana');
    expect(value.className).toMatch(/\btextBody\b/);
    expect(value.className).not.toMatch(/textLabel|textBodyBold/);
    const chevron = trigger.querySelector('svg');
    expect(chevron).toHaveAttribute('width', '20');
  });

  test('opens a dialog with a listbox, marks the current option and picks on click', () => {
    const onChange = mock();
    renderUi(() => <Harness onChange={onChange} />, { width: 1200 });
    fireEvent.click(screen.getByRole('button', { name: 'Fruit' }));
    expect(screen.getByRole('dialog', { name: 'Fruit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fruit' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByRole('dialog')).not.toHaveAttribute(
      'aria-modal',
      'true'
    );
    const listbox = screen.getByRole('listbox', { name: 'Fruit' });
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(4);
    expect(listbox).toContainElement(options[0] ?? null);
    expect(screen.getByRole('option', { name: 'Banana' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('option', { name: 'Apple' })).toHaveAttribute(
      'aria-selected',
      'false'
    );
    expect(screen.getByRole('option', { name: 'Cherry' })).toBeDisabled();
    expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();

    fireEvent.click(screen.getByRole('option', { name: 'Date' }));
    expect(onChange).toHaveBeenCalledWith('date');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Fruit' })).toHaveTextContent(
      'Date'
    );
  });
});

describe('Select', () => {
  test('user-event click picks a portaled option', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = mock();
    renderUi(() => <Harness onChange={onChange} />, { width: 1200 });
    await user.click(screen.getByRole('button', { name: 'Fruit' }));
    await user.click(screen.getByRole('option', { name: 'Date' }));
    expect(onChange).toHaveBeenCalledWith('date');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('arrow keys rove over enabled options, Enter picks, Escape closes', async () => {
    const user = userEvent.setup();
    const onChange = mock();
    renderUi(() => <Harness onChange={onChange} />, { width: 1200 });
    fireEvent.click(screen.getByRole('button', { name: 'Fruit' }));
    expect(screen.getByRole('option', { name: 'Banana' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Date' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('option', { name: 'Date' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenCalledWith('apple');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Fruit' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('type-ahead moves focus to the first option starting with the typed letter', async () => {
    const user = userEvent.setup();
    renderUi(() => <Harness initial="apple" />, { width: 1200 });
    fireEvent.click(screen.getByRole('button', { name: 'Fruit' }));
    expect(screen.getByRole('option', { name: 'Apple' })).toHaveFocus();
    await user.keyboard('d');
    expect(screen.getByRole('option', { name: 'Date' })).toHaveFocus();
  });
});

describe('Select', () => {
  test('searchable select filters the listbox from the search field', async () => {
    const user = userEvent.setup();
    renderUi(() => <Harness searchable />, { width: 1200 });
    fireEvent.click(screen.getByRole('button', { name: 'Fruit' }));
    const search = screen.getByRole('searchbox', { name: 'Search…' });
    expect(search).toHaveFocus();
    await user.type(search, 'ap');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: 'Apple' })).toBeInTheDocument();
    await user.clear(search);
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  test('disabled trigger does not open; placeholder shows when nothing matches', () => {
    renderUi(() => (
      <SurfaceStackProvider>
        <Select
          options={FRUIT}
          value="nope"
          onValueChange={() => {}}
          placeholder={asLocalized('Choose a fruit')}
          disabled
          aria-label="Fruit"
        />
      </SurfaceStackProvider>
    ));
    const trigger = screen.getByRole('button', { name: 'Fruit' });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveTextContent('Choose a fruit');
    expect(screen.getByText('Choose a fruit').className).toMatch(
      /text-text-secondary/
    );
    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Select', () => {
  test('tags its root as Select and picks a value', () => {
    const onChange = mock();
    renderUi(
      () => (
        <SurfaceStackProvider>
          <Select
            label="Size"
            options={[
              { value: 'sm', label: 'Small' },
              { value: 'lg', label: 'Large' },
            ]}
            value="sm"
            onValueChange={onChange}
          />
        </SurfaceStackProvider>
      ),
      { width: 1200 }
    );
    expect(mustQuery('[data-component="Select"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Size' }));
    fireEvent.click(screen.getByRole('option', { name: 'Large' }));
    expect(onChange).toHaveBeenCalledWith('lg');
  });
});
