import { describe, expect, mock, test } from 'bun:test';
import { asLocalized } from '@pkgs/i18n-shared-ts/localized-string';
import { Chip } from '@pkgs/ui-root-client-ts/chip';
import { ChipGroup } from '@pkgs/ui-root-client-ts/chip-group';
import {
  CopyToClipboardField,
  DEFAULT_COPIED_RESET_MS,
} from '@pkgs/ui-root-client-ts/copy-to-clipboard-field';
import { FormActionsFooter } from '@pkgs/ui-root-client-ts/form-actions-footer';
import {
  MultiSelectSwatchGrid,
  toggleSwatch,
} from '@pkgs/ui-root-client-ts/multi-select-swatch-grid';
import {
  NumberStepper,
  stepValue,
} from '@pkgs/ui-root-client-ts/number-stepper';
import {
  SegmentedControl,
  segmentIndicatorCss,
} from '@pkgs/ui-root-client-ts/segmented-control';
import { SocialSignInButton } from '@pkgs/ui-root-client-ts/social-sign-in-button';
import { arraysEqualAsSets } from '@pkgs/ui-root-shared-ts/arrays-equal-as-sets';
import { fireEvent, screen } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { renderUi } from './render';

describe('Chip / ChipGroup', () => {
  test('Chip is a toggle button with aria-pressed and fixed height', () => {
    const onClick = mock();
    renderUi(() => <Chip label="All" selected onClick={onClick} />);
    const el = screen.getByRole('button', { name: 'All' });
    expect(el).toHaveAttribute('aria-pressed', 'true');
    expect(el.className).toMatch(/\bchip\b/);
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('ChipGroup is a radiogroup that selects exactly one option', () => {
    const onSelect = mock();
    renderUi(() => (
      <ChipGroup
        label="Filter"
        options={[
          { key: 'a', label: 'Alpha' },
          { key: 'b', label: 'Beta' },
        ]}
        selected="a"
        onSelect={onSelect}
      />
    ));
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Alpha' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Beta' }));
    expect(onSelect).toHaveBeenCalledWith('b');
  });
});

describe('SegmentedControl', () => {
  test('radiogroup semantics + indicator geometry', () => {
    const [sel, setSel] = createSignal<'x' | 'y'>('x');
    renderUi(() => (
      <SegmentedControl
        aria-label="Mode"
        segments={[
          { key: 'x', label: 'X' },
          { key: 'y', label: 'Y' },
        ]}
        selected={sel()}
        onSelect={setSel}
      />
    ));
    expect(screen.getByRole('radiogroup', { name: 'Mode' })).toBeVisible();
    const y = screen.getByRole('radio', { name: 'Y' });
    expect(y).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(y);
    expect(y).toHaveAttribute('aria-checked', 'true');
    const geo = segmentIndicatorCss(1, 2);
    expect(geo.width).toContain('/ 2)');
    expect(geo.left).toBe('4px');
    expect(geo.transform).toBe('translateX(calc(1 * (100% + 4px)))');
  });
});

describe('NumberStepper', () => {
  test('Numberlink board-size controls point at their own dimension', () => {
    // regression: number-stepper-controls-missing-value
    const props = { value: 5, min: 2, max: 20, onChange: mock() };
    renderUi(() => (
      <>
        <NumberStepper {...props} label="Columns" />
        <NumberStepper {...props} label="Rows" />
      </>
    ));
    for (const dimension of ['Columns', 'Rows']) {
      const spin = screen.getByRole('spinbutton', { name: dimension });
      expect(spin.id).not.toBe('');
      expect(document.getElementById(spin.id) === spin).toBe(true);
      for (const action of ['Increase', 'Decrease'])
        expect(
          screen.getByRole('button', { name: `${action} ${dimension}` })
        ).toHaveAttribute('aria-controls', spin.id);
    }
  });

  test('spinbutton aria + increment/decrement clamp', () => {
    renderUi(() => {
      const [v, setV] = createSignal(9);
      return (
        <NumberStepper
          label="Players"
          value={v()}
          onChange={setV}
          min={1}
          max={10}
        />
      );
    });
    const spin = screen.getByRole('spinbutton', { name: 'Players' });
    expect(spin).toHaveAttribute('aria-valuenow', '9');
    expect(spin).toHaveAttribute('aria-valuemax', '10');
    const inc = screen.getByRole('button', { name: 'Increase Players' });
    fireEvent.click(inc);
    expect(spin).toHaveAttribute('aria-valuenow', '10');
    fireEvent.click(inc);
    expect(spin).toHaveAttribute('aria-valuenow', '10');
    expect(inc).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Players' }));
    expect(spin).toHaveAttribute('aria-valuenow', '9');
    expect(stepValue(9, 5, 1, 10)).toBe(10);
  });
});

describe('MultiSelectSwatchGrid', () => {
  test('toggles swatches with aria-checked and helpers agree', () => {
    const onChange = mock();
    renderUi(() => (
      <MultiSelectSwatchGrid
        label="Colors"
        palette={['ff0000', '00ff00']}
        value={['ff0000']}
        onChange={onChange}
      />
    ));
    const red = screen.getByRole('checkbox', { name: 'Color ff0000' });
    expect(red).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Color 00ff00' }));
    expect(onChange).toHaveBeenCalledWith(['ff0000', '00ff00']);
    expect(toggleSwatch(['a'], 'a')).toEqual([]);
    expect(arraysEqualAsSets(['a', 'b'], ['b', 'a'])).toBe(true);
  });
});

describe('SocialSignInButton', () => {
  test('renders the provider label, brand glyph, and blocks when loading', () => {
    const onClick = mock();
    renderUi(() => (
      <>
        <SocialSignInButton provider="google" onClick={onClick} />
        <SocialSignInButton
          provider="google"
          action="signIn"
          loading
          onClick={onClick}
        />
      </>
    ));
    const btn = screen.getByRole('button', { name: 'Continue with Google' });
    expect(btn.querySelector('[data-brand="google"] img')).not.toBeNull();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    const busy = screen.getByRole('button', { name: 'Sign in with Google' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(busy);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('CopyToClipboardField', () => {
  test('copies via the injected sink and flips to the copied label', async () => {
    const copy = mock(async (_text: string) => {});
    const { clock } = renderUi(() => (
      <CopyToClipboardField
        value="ABC-123"
        copy={copy}
        label="Invite code"
        copiedLabel={asLocalized('Copied!')}
      />
    ));
    const trigger = screen.getByRole('button', { name: 'Copy to clipboard' });
    expect(trigger).toHaveTextContent('ABC-123');
    fireEvent.click(trigger);
    await Promise.resolve();
    expect(copy).toHaveBeenCalledWith('ABC-123');
    expect(
      await screen.findByRole('button', { name: 'Copied!' })
    ).toHaveAttribute('data-copied', 'true');
    clock.advance(DEFAULT_COPIED_RESET_MS);
    expect(trigger).toHaveAttribute('data-copied', 'false');
  });
});

describe('FormActionsFooter', () => {
  test('submit runs the operation and a toast says it saved; cancel fires', async () => {
    const operation = mock(async () => {});
    const onCancel = mock();
    renderUi(() => (
      <FormActionsFooter
        submit={{
          label: 'Save',
          loadingLabel: 'Saving…',
          successLabel: 'Saved',
          operation,
        }}
        cancel={{ label: 'Cancel', onClick: onCancel }}
      />
    ));
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toHaveAttribute('type', 'submit');
    fireEvent.click(save);
    expect(operation).toHaveBeenCalledTimes(1);
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveTextContent('Saved');
    expect(toast).toHaveAttribute('data-tone', 'success');
    // The button is still the Save button; nothing was written on it.
    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Saved' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

test('Google sign-in uses the vendor dark button and full-color mark', () => {
  renderUi(() => <SocialSignInButton provider="google" onClick={() => {}} />);
  const button = screen.getByRole('button', { name: 'Continue with Google' });
  expect(button.style.borderColor).toBe('#8E918F');
  expect(button.style.backgroundColor).toBe('#131314');
  expect(button.querySelector('p')?.style.fontFamily).toContain('Google Sans');
  expect(button.querySelector('img')?.getAttribute('width')).toBe('20');
  expect(button.querySelector('.grayscale')).toBeNull();
});

test('Google sign-in uses the vendor light button in light mode', () => {
  renderUi(() => <SocialSignInButton provider="google" onClick={() => {}} />, {
    colorScheme: 'light',
  });
  const button = screen.getByRole('button', { name: 'Continue with Google' });
  expect(button.style.borderColor).toBe('#747775');
  expect(button.style.backgroundColor).toBe('#FFFFFF');
  expect(button.querySelector('p')?.style.color).toBe('#1F1F1F');
});
