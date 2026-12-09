import { expect, test } from 'bun:test';
import { GameReviewScreen } from '@pkgs/game-ui-client-ts/game-review-screen';
import { GameLayout } from '@pkgs/game-ui-client-ts/game-screen';
import { GameSetupPanel } from '@pkgs/game-ui-client-ts/game-setup-panel';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { FormActionsFooter } from '@pkgs/ui-root-client-ts/form-actions-footer';
import { FormScreen } from '@pkgs/ui-root-client-ts/form-screen';
import { MainMenuScreen } from '@pkgs/ui-root-client-ts/main-menu-screen';
import { SCREEN_MAX_WIDTH } from '@pkgs/ui-root-client-ts/screen-base-types';
import { ScreenIntro } from '@pkgs/ui-root-client-ts/screen-intro';
import { fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush, Show } from 'solid-js';
import { renderUi } from './render';

function mustHtmlElement(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`No element matches ${selector}`);
  return element;
}

// regression: ui-menu-helper-nested-paragraph
test('menu helpers accept block content without nesting paragraphs', () => {
  const view = renderUi(() => (
    <MainMenuScreen
      screenId="menu-helper"
      items={[]}
      helper={<p>The host picks the game.</p>}
    />
  ));
  expect(view.container.querySelectorAll('p p').length).toBe(0);
  expect(view.getByText('The host picks the game.').textContent).toBe(
    'The host picks the game.'
  );
});

// regression: ui-screen-empty-reactive-slots
test('false reactive slots do not reserve rails, footer chrome or setup actions', () => {
  const [visible, setVisible] = createSignal(false);
  const view = renderUi(() => (
    <ContentScreen
      screenId="slots"
      breadcrumbs={[{ name: 'Slots' }]}
      footer={<Show when={visible()}>Footer</Show>}
    >
      <GameLayout aside={<Show when={visible()}>Record</Show>}>
        <input aria-label="Board" />
      </GameLayout>
      <GameSetupPanel
        title="Setup"
        actions={<Show when={visible()}>Start</Show>}
        details={<Show when={visible()}>Options</Show>}
      />
    </ContentScreen>
  ));
  const input = view.getByRole('textbox');
  expect(view.container.querySelector('[data-has-aside="true"]') === null).toBe(
    true
  );
  expect(
    view.container.querySelector('[data-component="ScreenFooter"]') === null
  ).toBe(true);
  expect(
    view.container.querySelector('[data-component="GameActions"]') === null
  ).toBe(true);
  setVisible(true);
  flush();
  expect(
    view.container.querySelector('[data-has-aside="true"]')
  ).not.toBeNull();
  expect(
    view.container.querySelector('[data-component="ScreenFooter"]')
  ).not.toBeNull();
  expect(view.getByRole('textbox') === input).toBe(true);
  setVisible(false);
  flush();
  expect(view.container.querySelector('[data-has-aside="true"]') === null).toBe(
    true
  );
  expect(view.getByRole('textbox') === input).toBe(true);
});

// regression: ui-screen-empty-reactive-slots
test('a footer that arrives after the screen is up shows on a phone and a desktop', () => {
  for (const width of [390, 1200]) {
    const [visible, setVisible] = createSignal(false);
    const view = renderUi(
      () => (
        <ContentScreen
          screenId="late-footer"
          breadcrumbs={[{ name: 'Late footer' }]}
          footer={visible() ? <p>Footer</p> : undefined}
        >
          <input aria-label="Body" />
        </ContentScreen>
      ),
      { width }
    );
    const footer = () =>
      view.container.querySelector('[data-component="ScreenFooter"]');
    expect(footer()).toBeNull();
    setVisible(true);
    flush();
    expect(footer()?.textContent).toBe('Footer');
    setVisible(false);
    flush();
    expect(footer()).toBeNull();
    view.unmount();
  }
});

// regression: ui-screen-empty-reactive-slots
test('a review with an empty reactive rail keeps the menu measure', () => {
  const [visible, setVisible] = createSignal(false);
  renderUi(() => (
    <GameReviewScreen
      screenId="review"
      aside={<Show when={visible()}>Record</Show>}
    >
      <input aria-label="Board" />
    </GameReviewScreen>
  ));
  const content = () => mustHtmlElement('[data-component="ScrollViewContent"]');
  expect(content().style.maxWidth).toBe(SCREEN_MAX_WIDTH.menu);
  setVisible(true);
  flush();
  expect(content().style.maxWidth).toBe('100%');
  setVisible(false);
  flush();
  expect(content().style.maxWidth).toBe(SCREEN_MAX_WIDTH.menu);
});

// regression: ui-form-screen-native-submit
test('native form submission and save clicks share one operation and stay on the editor', async () => {
  let submissions = 0;
  let finish: () => void = () => {};
  const view = renderUi(() => (
    <FormScreen
      screenId="form"
      breadcrumbs={[{ name: 'Editor' }]}
      submit={{
        label: 'Save',
        successLabel: 'Saved',
        operation: () => {
          submissions += 1;
          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        },
      }}
    >
      <input aria-label="Name" />
    </FormScreen>
  ));
  const input = view.getByRole<HTMLInputElement>('textbox');
  expect(input.form).not.toBeNull();
  const form = input.form;
  if (form === null) throw new Error('Editor is not associated with a form');
  const button = view.getByRole<HTMLButtonElement>('button', { name: 'Save' });
  expect(button.form === form).toBe(true);
  fireEvent.submit(form);
  fireEvent.submit(form);
  fireEvent.click(button);
  expect(submissions).toBe(1);
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(view.getByRole('textbox') === input).toBe(true);
  expect(screen.getByTestId('toast')).toHaveTextContent('Saved');
  expect(view.getByRole('button', { name: 'Save' })).toBeDefined();
});

// regression: ui-form-actions-stale-props
test('replacing form actions updates labels, disabled state and operation', async () => {
  let calls = 0;
  let cancellations = 0;
  const save = () => {
    calls += 100;
    return Promise.resolve();
  };
  const publish = () => {
    calls += 1;
    return Promise.resolve();
  };
  const [enabled, setEnabled] = createSignal(false);
  const view = renderUi(() => (
    <FormActionsFooter
      submit={{
        label: enabled() ? 'Publish' : 'Save',
        disabled: !enabled(),
        operation: enabled() ? publish : save,
      }}
      cancel={
        enabled()
          ? {
              label: 'Back',
              onClick: () => {
                cancellations += 1;
              },
            }
          : undefined
      }
    />
  ));
  expect(
    view.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled
  ).toBe(true);
  setEnabled(true);
  flush();
  const button = view.getByRole<HTMLButtonElement>('button', {
    name: 'Publish',
  });
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await Promise.resolve();
  expect(calls).toBe(1);
  fireEvent.click(view.getByRole('button', { name: 'Back' }));
  expect(cancellations).toBe(1);
});

// regression: ui-screen-empty-reactive-slots
test('empty setup stages disappear while zero remains valid supporting content', () => {
  const [record, setRecord] = createSignal(false);
  const view = renderUi(() => (
    <GameLayout aside={<Show when={record()}>{0}</Show>}>{null}</GameLayout>
  ));
  expect(
    view.container.querySelector('[data-component="GameLayout"]') === null
  ).toBe(true);
  setRecord(true);
  flush();
  expect(
    view.container.querySelector('[data-has-aside="true"]')?.textContent
  ).toBe('0');
  setRecord(false);
  flush();
  expect(
    view.container.querySelector('[data-component="GameLayout"]') === null
  ).toBe(true);
});

// regression: ui-screen-empty-reactive-slots
test('an empty lazy title does not create an invisible heading', () => {
  const [visible, setVisible] = createSignal(false);
  const view = renderUi(() => (
    <ScreenIntro
      title={<Show when={visible()}>Round review</Show>}
      subtitle={null}
    />
  ));
  expect(view.queryAllByRole('heading').length).toBe(0);
  expect(
    view.container.querySelector('[data-component="ScreenIntro"]') === null
  ).toBe(true);
  setVisible(true);
  flush();
  expect(view.getByRole('heading', { level: 1 }).textContent).toBe(
    'Round review'
  );
  setVisible(false);
  flush();
  expect(view.queryAllByRole('heading').length).toBe(0);
});
