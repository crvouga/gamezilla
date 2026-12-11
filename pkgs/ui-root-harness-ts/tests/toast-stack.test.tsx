import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrameChromeProvider } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush, Show } from 'solid-js';
import { renderUi } from './render';

test('an alert floats outside the page, never changes it, and closes until it changes', () => {
  const [away, setAway] = createSignal(false);
  renderUi(() => (
    <div data-testid="page">
      <ToastStack>
        <Show when={away()}>
          <Notice tone="info">The host is offline.</Notice>
        </Show>
      </ToastStack>
      <p>Board</p>
    </div>
  ));
  const page = screen.getByTestId('page');
  const before = page.innerHTML;
  const stack = () => document.querySelector('[data-component="ToastStack"]');
  expect(stack()).toBeNull();
  setAway(true);
  flush();
  expect(stack()?.getAttribute('role')).toBe('region');
  expect(stack()?.getAttribute('aria-live')).toBe('polite');
  expect(page.contains(stack())).toBe(false);
  expect(stack()?.textContent).toContain('The host is offline.');
  expect(page.innerHTML).toBe(before);
  fireEvent.click(screen.getByTestId('toast-dismiss'));
  expect(stack()).toBeNull();
  setAway(false);
  flush();
  setAway(true);
  flush();
  expect(stack()).not.toBeNull();
});

test('an alert with its own dismiss shows exactly one close, and the stack keeps its close for alerts without one', () => {
  // regression: alert-shows-two-dismiss-buttons
  const [own, setOwn] = createSignal(true);
  const dismissed: string[] = [];
  renderUi(() => (
    <ToastStack>
      <Notice
        tone="warning"
        onDismiss={own() ? () => dismissed.push('notice') : undefined}
      >
        Your new space wasn't created.
      </Notice>
    </ToastStack>
  ));
  const closes = () =>
    document.querySelectorAll(
      '[data-component="ToastStack"] [data-component="NoticeDismiss"], [data-component="ToastStack"] [data-testid="toast-dismiss"]'
    );
  expect(closes()).toHaveLength(1);
  expect(screen.queryByTestId('toast-dismiss')).toBeNull();
  setOwn(false);
  flush();
  expect(closes()).toHaveLength(1);
  expect(screen.queryByTestId('toast-dismiss')).not.toBeNull();
});

test('alerts rise clear of a live space pill docked above the tab bar', () => {
  // regression: alerts-and-floating-action-overlap-docked-pill
  const [docked, setDocked] = createSignal(true);
  renderUi(() => (
    <AppFrameChromeProvider>
      <Show when={docked()}>
        <LiveSpacePill
          title="Chess"
          label="Return to Chess"
          placement="dock"
          onOpen={() => undefined}
        />
      </Show>
      <ToastStack>
        <Notice tone="warning">Your new space wasn't created.</Notice>
      </ToastStack>
    </AppFrameChromeProvider>
  ));
  const stack = () => document.querySelector('[data-component="ToastStack"]');
  expect(stack()?.hasAttribute('data-docked-pill')).toBe(true);
  setDocked(false);
  flush();
  expect(stack()?.hasAttribute('data-docked-pill')).toBe(false);
});

// regression: toast-dismiss-clipped-inside-short-alert
test('a one-line alert is as tall as the close control that sits in its corner', () => {
  const css = readFileSync(
    new URL(
      '../../ui-root-client-ts/src/toast-stack/toast-stack.module.css',
      import.meta.url
    ),
    'utf8'
  );
  const item = css.slice(
    css.indexOf('.item {'),
    css.indexOf('}', css.indexOf('.item {'))
  );
  expect(item).toContain(
    'min-height: calc(var(--ui-control-size-md) + 2 * var(--ui-space-1))'
  );
});

// regression: two-alert-stacks-lie-over-each-other
test('bottom stacks share one host whatever clears they ask for, the top keeps its own', () => {
  renderUi(() => (
    <>
      <ToastStack>
        <Notice tone="info">The host is offline.</Notice>
      </ToastStack>
      <ToastStack>
        <Notice tone="error">That did not go through.</Notice>
      </ToastStack>
      <ToastStack placement="above-commands">
        <Notice tone="warning">Pick a column.</Notice>
      </ToastStack>
      <ToastStack placement="top">
        <Notice tone="info">Reconnecting.</Notice>
      </ToastStack>
    </>
  ));
  const stacks = [
    ...document.querySelectorAll('[data-component="ToastStack"]'),
  ];
  expect(stacks).toHaveLength(4);
  expect(stacks[0]?.parentElement).toBe(stacks[1]?.parentElement);
  expect(stacks[2]?.parentElement).toBe(stacks[0]?.parentElement);
  expect(stacks[3]?.parentElement).not.toBe(stacks[0]?.parentElement);
});

test('an alert nearer the edge that leaves keeps its room, so the other stays put', () => {
  const [left, setLeft] = createSignal(true);
  const [right, setRight] = createSignal(true);
  renderUi(() => (
    <>
      <ToastStack>
        <Show when={left()}>
          <Notice tone="info">Left.</Notice>
        </Show>
      </ToastStack>
      <ToastStack>
        <Show when={right()}>
          <Notice tone="info">Right.</Notice>
        </Show>
      </ToastStack>
    </>
  ));
  const host = document.querySelector(
    '[data-component="ToastStack"]'
  )?.parentElement;
  const places = () => document.querySelectorAll('[data-toast-place]').length;
  expect(host?.children).toHaveLength(2);
  const nearest = host?.firstElementChild?.textContent.includes('Left.')
    ? { leave: setLeft, other: setRight }
    : { leave: setRight, other: setLeft };
  nearest.leave(false);
  flush();
  expect(places()).toBe(1);
  expect(host?.firstElementChild?.hasAttribute('data-toast-place')).toBe(true);
  nearest.other(false);
  flush();
  expect(places()).toBe(0);
});

test('alerts pile up from the edge they sit on', () => {
  const sheet = readFileSync(
    new URL(
      '../../ui-root-client-ts/src/toast-stack/toast-stack.module.css',
      import.meta.url
    ),
    'utf8'
  );
  expect(sheet).toMatch(/\.host \{[^}]*flex-direction: column-reverse;/);
  expect(sheet).toMatch(
    /\.host\[data-placement="top"\] \{\s*flex-direction: column;/
  );
});
