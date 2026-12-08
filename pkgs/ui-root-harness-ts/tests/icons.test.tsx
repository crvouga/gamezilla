import { describe, expect, test } from 'bun:test';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import * as Icons from '@pkgs/ui-root-client-ts/icons';
import { HouseIcon, XIcon } from '@pkgs/ui-root-client-ts/icons';
import { OnColorProvider } from '@pkgs/ui-root-client-ts/on-color-context';
import { screen } from '@solidjs/testing-library';
import { renderUi } from './render';

const PLAIN_STOP_SQUARE_PATH =
  'M15.5 4c.28 0 .5.22.5.5v11a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11c0-.28.22-.5.5-.5zm-11-1C3.67 3 3 3.67 3 4.5v11c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-11c0-.83-.67-1.5-1.5-1.5z';

function isIconComponent(value: unknown): value is IconComponent {
  return typeof value === 'function';
}

function renderIconPath(Icon: IconComponent): string {
  const view = renderUi(() => <Icon />);
  const d = view.container.querySelector('svg path')?.getAttribute('d') ?? '';
  view.unmount();
  return d;
}

describe('icons', () => {
  test('decorative by default, labelled icons expose role=img', () => {
    renderUi(() => (
      <>
        <HouseIcon dataSet={{ testid: 'deco' }} />
        <XIcon label="Close" size="sm" />
      </>
    ));
    expect(screen.getByTestId('deco')).toHaveAttribute('aria-hidden', 'true');
    const labelled = screen.getByRole('img', { name: 'Close' });
    const svg = labelled.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('width')).toBe('16');
  });

  test('color resolves tokens; default stroke follows --ui-on-icon', () => {
    renderUi(() => (
      <>
        <HouseIcon tone="destructive" dataSet={{ testid: 'tok' }} />
        <OnColorProvider value={{ fg: '#fff', fgMuted: '#eee', icon: '#abc' }}>
          <HouseIcon dataSet={{ testid: 'ctx' }} />
        </OnColorProvider>
      </>
    ));
    expect(
      screen.getByTestId('tok').querySelector('svg')?.getAttribute('stroke')
    ).toBe('var(--ui-color-destructive)');
    const ctx = screen.getByTestId('ctx');
    expect(ctx.querySelector('svg')?.getAttribute('stroke')).toBe(
      'var(--ui-on-icon)'
    );
    expect(ctx.parentElement?.style.getPropertyValue('--ui-on-icon')).toBe(
      '#abc'
    );
  });
});

test('no exported icon renders the plain stop square; FlagIcon and PowerIcon are distinct', () => {
  expect(Reflect.get(Icons, 'CircleStopIcon')).toBeUndefined();
  const flag = Reflect.get(Icons, 'FlagIcon');
  const power = Reflect.get(Icons, 'PowerIcon');
  expect(isIconComponent(flag)).toBe(true);
  expect(isIconComponent(power)).toBe(true);
  if (!isIconComponent(flag) || !isIconComponent(power)) return;
  const flagPath = renderIconPath(flag);
  const powerPath = renderIconPath(power);
  expect(flagPath).not.toBe('');
  expect(powerPath).not.toBe('');
  expect(flagPath).not.toBe(PLAIN_STOP_SQUARE_PATH);
  expect(powerPath).not.toBe(PLAIN_STOP_SQUARE_PATH);
  expect(flagPath).not.toBe(powerPath);
  for (const [name, Icon] of Object.entries(Icons)) {
    if (!isIconComponent(Icon)) continue;
    expect(renderIconPath(Icon), name).not.toBe(PLAIN_STOP_SQUARE_PATH);
  }
});
