import { describe, expect, mock, test } from 'bun:test';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { BackIconButton } from '@pkgs/ui-root-client-ts/back-icon-button';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CloseIconButton } from '@pkgs/ui-root-client-ts/close-icon-button';
import { FloatingActionButton } from '@pkgs/ui-root-client-ts/floating-action-button';
import {
  ICON_BUTTON_MIN_HIT_TARGET,
  IconButton,
  iconButtonAvatarContentSize,
} from '@pkgs/ui-root-client-ts/icon-button';
import {
  ChevronRightIcon,
  PlusIcon,
  SettingsIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { MutationStateTransition } from '@pkgs/ui-root-client-ts/mutation-lifecycle';
import type { OverflowMenuRenderProps } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { OverflowMenuButton } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { TOAST_DURATION_MS } from '@pkgs/ui-root-client-ts/toaster';
import {
  LOADING_FACE_DELAY_MS,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { createContext, createSignal, flush, Show, useContext } from 'solid-js';
import { cssOf, mustQuery, renderUi } from './render';

// regression: ui-translated-icon-label-unnamed
test('translated icon labels name their button without showing the tooltip', () => {
  renderUi(() => (
    <IconButton label={<Trans>Close space</Trans>}>
      <PlusIcon />
    </IconButton>
  ));
  expect(screen.getByRole('button', { name: 'Close space' })).toBeEnabled();
});

describe('Button', () => {
  // regression: feedback-template-submit
  test('defaults to a non-submitting button inside forms', () => {
    const onSubmit = mock((event: SubmitEvent) => event.preventDefault());
    renderUi(() => (
      <form onSubmit={onSubmit}>
        <Button title="Bug" />
      </form>
    ));
    const button = screen.getByRole('button', { name: 'Bug' });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  // regression: button-press-rereads-props
  test('a press builds nothing from the props it was given', () => {
    const Needs = createContext<string>();
    function Offer(): JSX.Element {
      useContext(Needs);
      return <span>offer</span>;
    }
    const onClick = mock();
    renderUi(() => (
      <Needs value="provided">
        <Button
          title="Next"
          intent={Offer() === undefined ? 'neutral' : 'primary'}
          onClick={onClick}
        />
      </Needs>
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('renders a native button, fires onClick, and applies size', () => {
    const onClick = mock();
    renderUi(() => <Button title="Save" onClick={onClick} size="sm" />);
    const el = screen.getByRole('button', { name: 'Save' });
    expect(el.tagName).toBe('BUTTON');
    expect(el).toHaveAttribute('data-phase', 'idle');
    expect(el).toHaveAttribute('data-size', 'sm');
    expect(el).toHaveAttribute('data-face', 'primary');
    expect(el.className).toContain('btn');
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('Button surfaces', () => {
  test('variants change the surface: solid fills, outline borders', () => {
    renderUi(() => (
      <>
        <Button title="Solid" intent="primary" variant="solid" />
        <Button title="Outline" intent="primary" variant="outline" />
        <Button title="Ghost" variant="ghost" />
      </>
    ));
    expect(screen.getByRole('button', { name: 'Solid' })).toHaveAttribute(
      'data-face',
      'primary'
    );
    expect(screen.getByRole('button', { name: 'Outline' })).toHaveAttribute(
      'data-face',
      'primary-outline'
    );
    expect(screen.getByRole('button', { name: 'Ghost' })).toHaveAttribute(
      'data-face',
      'primary-ghost'
    );
  });
});

describe('Button interaction', () => {
  test('disabled and loading block clicks; loading is aria-busy', () => {
    const onClick = mock();
    renderUi(() => (
      <>
        <Button title="Off" disabled onClick={onClick} />
        <Button title="Busy" loading onClick={onClick} loadingLabel="Saving…" />
      </>
    ));
    const off = screen.getByRole('button', { name: 'Off' });
    expect(off).toBeDisabled();
    fireEvent.click(off);
    const busy = screen.getByRole('button', { name: 'Saving…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveAttribute('data-phase', 'loading');
    fireEvent.click(busy);
    fireEvent.click(busy);
    expect(onClick).not.toHaveBeenCalled();
    expect(busy).toBeDisabled();
  });

  test('keyboard focus reaches the primary button without hovering', async () => {
    const user = userEvent.setup();
    renderUi(() => (
      <div data-reduced-motion="true">
        <Button title="Save" />
        <Button title="Cancel" intent="neutral" variant="outline" />
      </div>
    ));
    const save = screen.getByRole('button', { name: 'Save' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(save).toHaveAttribute('data-face', 'primary');
    expect(cancel).toHaveAttribute('data-face', 'neutral-outline');
    expect(save.className).toContain('clickable');
    expect(save.className).toContain('btn');
    await user.tab();
    expect(document.activeElement).toBe(save);
    await user.tab();
    expect(document.activeElement).toBe(cancel);
  });
});

describe('Button layout', () => {
  test('fullWidth stretches and icon renders inline', () => {
    renderUi(() => <Button title="Add" icon={PlusIcon} fullWidth />);
    const el = screen.getByRole('button', { name: 'Add' });
    expect(el.className).toMatch(/w-full/);
    expect(el.querySelector('svg')).not.toBeNull();
  });

  test('endIcon stroke follows the button on-color (matches label)', () => {
    renderUi(() => (
      <Button
        title="Next"
        intent="danger"
        endIcon={<ChevronRightIcon dataSet={{ testid: 'end' }} />}
      />
    ));
    const end = screen.getByTestId('end');
    expect(end.querySelector('svg')?.getAttribute('stroke')).toBe(
      'var(--ui-on-icon)'
    );
    expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute(
      'data-face',
      'danger'
    );
  });
});

function MutationHarness(props: {
  operation: () => Promise<void>;
  onSuccess?: () => void;
  onPhaseChange?: (t: MutationStateTransition) => void;
}) {
  const m = useMutationButton({
    operation: () => props.operation(),
    labels: {
      idle: 'Join',
      loading: 'Joining…',
      success: 'Joined',
      error: 'Failed',
    },
    onSuccess: () => props.onSuccess?.(),
    onPhaseChange: (t) => props.onPhaseChange?.(t),
  });
  return <Button {...m.buttonProps} />;
}

function toastOf(): HTMLElement {
  return screen.getByTestId('toast');
}

describe('useMutationButton', () => {
  test('the button shows a spinner while pending; the outcome is a toast, never a new face', async () => {
    let resolve: () => void = () => {};
    const operation = mock(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        })
    );
    const onSuccess = mock();
    const phases: string[] = [];
    const { clock } = renderUi(() => (
      <MutationHarness
        operation={operation}
        onSuccess={onSuccess}
        onPhaseChange={(t) => phases.push(t.to)}
      />
    ));
    const join = screen.getByRole('button', { name: 'Join' });
    fireEvent.click(join);
    clock.advance(LOADING_FACE_DELAY_MS - 1);
    expect(join).toHaveAttribute('data-phase', 'idle');
    fireEvent.click(join);
    expect(operation).toHaveBeenCalledTimes(1);
    clock.advance(1);
    const busy = await screen.findByRole('button', { name: 'Joining…' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(busy);
    expect(operation).toHaveBeenCalledTimes(1);

    resolve();
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveTextContent('Joined');
    expect(toast).toHaveAttribute('data-tone', 'success');
    expect(screen.getByRole('button', { name: 'Join' })).toHaveAttribute(
      'data-phase',
      'idle'
    );
    expect(screen.queryByRole('button', { name: 'Joined' })).toBeNull();
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(phases).toEqual(['loading', 'success', 'idle']);

    clock.advance(TOAST_DURATION_MS);
    expect(screen.queryByTestId('toast')).toBeNull();
  });

  test('a success without a success label says nothing: the screen is the answer', async () => {
    function Silent() {
      const m = useMutationButton({
        operation: () => Promise.resolve(),
        labels: { idle: 'Open' },
      });
      return <Button {...m.buttonProps} />;
    }
    renderUi(() => <Silent />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await Promise.resolve();
    flush();
    expect(screen.queryByTestId('toast')).toBeNull();
  });
});

describe('useMutationButton instant and error', () => {
  test('an instant action never flashes a spinner', async () => {
    const onSuccess = mock();
    const phases: string[] = [];
    renderUi(() => (
      <MutationHarness
        operation={() => Promise.resolve()}
        onSuccess={onSuccess}
        onPhaseChange={(t) => phases.push(t.to)}
      />
    ));
    const join = screen.getByRole('button', { name: 'Join' });
    const faces: (string | null)[] = [];
    const watch = new MutationObserver(() => {
      faces.push(join.getAttribute('data-phase'));
    });
    watch.observe(join, { attributes: true, attributeFilter: ['data-phase'] });
    fireEvent.click(join);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    watch.disconnect();
    expect(phases).toEqual(['loading', 'success', 'idle']);
    expect(faces.filter((face) => face !== 'idle')).toEqual([]);
    expect(join).toHaveAttribute('data-phase', 'idle');
  });

  test('a failure is a toast with Try again; the button stays itself', async () => {
    const operation = mock<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('nope'))
      .mockResolvedValueOnce(undefined);
    renderUi(() => <MutationHarness operation={operation} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    const failed = await screen.findByTestId('toast');
    expect(failed).toHaveTextContent('Failed');
    expect(failed).toHaveAttribute('data-tone', 'error');
    expect(screen.getByRole('button', { name: 'Join' })).toHaveAttribute(
      'data-phase',
      'idle'
    );
    fireEvent.click(screen.getByTestId('toast-retry'));
    expect(operation).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(toastOf()).toHaveTextContent('Joined'));
    expect(toastOf()).toHaveAttribute('data-tone', 'success');
  });

  test('an error toast with a way forward stays until it is used or dismissed', async () => {
    const operation = mock<() => Promise<void>>().mockRejectedValue(
      new Error('nope')
    );
    const { clock } = renderUi(() => <MutationHarness operation={operation} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await screen.findByTestId('toast');
    clock.advance(TOAST_DURATION_MS * 4);
    expect(screen.getByTestId('toast')).toBeInTheDocument();
  });
});

function QuietHarness(props: {
  name: string;
  operation: () => Promise<void>;
  disabled?: boolean;
}) {
  const m = useMutationButton({
    operation: () => props.operation(),
    labels: {
      get idle() {
        return props.name;
      },
      get error() {
        return `${props.name} failed`;
      },
    },
    get disabled() {
      return props.disabled;
    },
  });
  return <Button {...m.buttonProps} />;
}

describe('useMutationButton failure toasts', () => {
  test('a later success on another control does not wipe out a failure still to retry', async () => {
    const fails = mock<() => Promise<void>>().mockRejectedValue(
      new Error('nope')
    );
    renderUi(() => (
      <>
        <QuietHarness name="Decline" operation={fails} />
        <MutationHarness operation={() => Promise.resolve()} />
      </>
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await screen.findByText('Decline failed');
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await screen.findByText('Joined');
    expect(screen.getByText('Decline failed')).toBeInTheDocument();
    expect(screen.getByTestId('toast-retry')).toBeInTheDocument();
  });
});

describe('useMutationButton failure toasts that follow their control', () => {
  test('pressing the control again clears the failure it left, even when its success says nothing', async () => {
    const operation = mock<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('nope'))
      .mockResolvedValueOnce(undefined);
    renderUi(() => <QuietHarness name="Join" operation={operation} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await screen.findByText('Join failed');
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await waitFor(() => expect(operation).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('toast')).toBeNull());
  });

  test('a failure toast goes away with the control it would retry', async () => {
    const operation = mock<() => Promise<void>>().mockRejectedValue(
      new Error('nope')
    );
    const [shown, setShown] = createSignal(true);
    renderUi(() => (
      <Show when={shown()}>
        <QuietHarness name="Join" operation={operation} />
      </Show>
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await screen.findByText('Join failed');
    setShown(false);
    flush();
    await waitFor(() => expect(screen.queryByTestId('toast')).toBeNull());
  });

  test('retrying from the toast respects a control that is disabled now', async () => {
    const operation = mock<() => Promise<void>>().mockRejectedValue(
      new Error('nope')
    );
    const [disabled, setDisabled] = createSignal(false);
    renderUi(() => (
      <QuietHarness name="Join" operation={operation} disabled={disabled()} />
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await screen.findByText('Join failed');
    setDisabled(true);
    flush();
    fireEvent.click(screen.getByTestId('toast-retry'));
    expect(operation).toHaveBeenCalledTimes(1);
  });
});

describe('IconButton family', () => {
  test('IconButton is a ≥44px button named by its label with a tooltip', () => {
    const onClick = mock();
    renderUi(() => (
      <IconButton label="Settings" size="sm" onClick={onClick}>
        <SettingsIcon size="sm" />
      </IconButton>
    ));
    const el = screen.getByRole('button', { name: 'Settings' });
    const css = cssOf(el);
    expect(css).toContain(`min-width:${ICON_BUTTON_MIN_HIT_TARGET}px`);
    expect(css).toContain(`min-height:${ICON_BUTTON_MIN_HIT_TARGET}px`);
    const tooltip = screen.getByRole('tooltip', { hidden: true });
    expect(el).toHaveAttribute('aria-describedby', tooltip.id);
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('tooltip="none" skips the bubble; disabled blocks clicks', () => {
    const onClick = mock();
    renderUi(() => (
      <IconButton label="Muted" tooltip="none" disabled onClick={onClick}>
        <SettingsIcon size="sm" />
      </IconButton>
    ));
    expect(screen.queryByRole('tooltip', { hidden: true })).toBeNull();
    const el = screen.getByRole('button', { name: 'Muted' });
    expect(el).toBeDisabled();
    fireEvent.click(el);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('avatar variant keeps the disc at `size` with ring padding', () => {
    renderUi(() => (
      <IconButton label="Me" variant="avatar" size="md" tooltip="none">
        <span style={{ width: `${iconButtonAvatarContentSize(40)}px` }} />
      </IconButton>
    ));
    const el = screen.getByRole('button', { name: 'Me' });
    expect(el).toHaveAttribute('data-variant', 'avatar');
    const disc = mustQuery('[data-component="IconButtonDisc"]');
    expect(cssOf(disc)).toContain('height:40px');
    expect(cssOf(disc)).toContain('padding:2px');
    expect(iconButtonAvatarContentSize(40)).toBe(36);
  });

  test('Back / Close icon buttons have localized names', () => {
    const back = mock();
    const close = mock();
    renderUi(() => (
      <>
        <BackIconButton onClick={back} />
        <CloseIconButton onClick={close} />
      </>
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(back).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('FloatingActionButton', () => {
  test('round FAB is the 52px control disc and extended FAB shows its label', () => {
    const onClick = mock();
    renderUi(() => (
      <>
        <FloatingActionButton aria-label="New" onClick={onClick} />
        <FloatingActionButton aria-label="Compose" label="Compose" />
      </>
    ));
    const fab = screen.getByRole('button', { name: 'New' });
    expect(fab.className).toContain('fab');
    expect(fab).toHaveAttribute('data-extended', 'false');
    expect(screen.getByRole('button', { name: 'Compose' })).toHaveAttribute(
      'data-extended',
      'true'
    );
    fireEvent.click(fab);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Compose' })).toHaveTextContent(
      'Compose'
    );
  });

  test('loading is aria-busy and inert', () => {
    const onClick = mock();
    renderUi(() => (
      <FloatingActionButton aria-label="Go" loading onClick={onClick} />
    ));
    const fab = screen.getByRole('button', { name: 'Go' });
    expect(fab).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(fab);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('OverflowMenuButton', () => {
  test('exposes a menu trigger and hands content to renderMenu', () => {
    const renderMenu = mock<(menu: OverflowMenuRenderProps) => JSX.Element>(
      () => null
    );
    const onAction = mock();
    renderUi(() => (
      <OverflowMenuButton
        aria-label="More"
        header={{ title: 'More' }}
        actions={[
          { id: 'a', label: 'Alpha', onClick: onAction, endsGroup: true },
          { id: 'b', label: 'Beta', onClick: () => {} },
        ]}
        renderMenu={renderMenu}
      />
    ));
    const trigger = screen.getByRole('button', { name: 'More' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const last = renderMenu.mock.calls.at(-1)?.[0];
    expect(last?.open).toBe(true);
    expect(last?.content.rows.map((r) => r.type)).toEqual([
      'item',
      'divider',
      'item',
    ]);
  });

  test('renders nothing without actions', () => {
    renderUi(() => (
      <OverflowMenuButton
        aria-label="More"
        header={{ title: 'x' }}
        actions={[]}
      />
    ));
    expect(screen.queryByRole('button')).toBeNull();
  });
});

// regression: ui-loading-button-unnamed
test('a spinner-only loading button retains its action name', () => {
  renderUi(() => <Button title={<Trans>Save</Trans>} loading />);
  expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute(
    'aria-busy',
    'true'
  );
});
