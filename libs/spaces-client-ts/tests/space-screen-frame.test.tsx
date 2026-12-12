import { afterEach, expect, test } from 'bun:test';
import {
  type SpaceDetailStatus,
  type SpaceScreenChromeValue,
  SpaceScreenChromeValueProvider,
} from '@libs/spaces-client-ts/space-screen-chrome';
import { SpaceScreenFrame } from '@libs/spaces-client-ts/space-screen-frame';
import { ClaimSpaceShell } from '@libs/spaces-client-ts/space-shell-claim';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  DeferredFallback,
  deferredComponent,
} from '@pkgs/async-root-client-ts/deferred-component';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

const noop = (): void => {};

function chrome(status: SpaceDetailStatus): SpaceScreenChromeValue {
  return {
    spaceId: 'space-1',
    spaceName: 'Friday game night',
    title: 'Chess',
    runsRoom: false,
    hostName: 'avery',
    people: [{ id: 'me', kind: 'person', name: 'sam', you: true }],
    hostOffline: false,
    status,
    onBack: noop,
    backLabel: undefined,
    onMembers: noop,
    onSettings: undefined,
    onMinimize: noop,
    onLeave: noop,
    onStop: undefined,
    onPersonAction: noop,
    personCapabilities: [],
    testIds: {
      back: Handles.spaceBackToSpaces,
      title: Handles.spaceTitle,
      people: Handles.spaceMembersButton,
      settings: Handles.spaceSettings,
      minimize: Handles.spaceClose,
      leave: Handles.spaceLeave,
      stop: Handles.spaceStop,
    },
  };
}

function renderFrame(
  status: SpaceDetailStatus | (() => SpaceDetailStatus),
  screen: () => JSX.Element
) {
  const time = createHarnessClock();
  return renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 800 }}>
        <SpaceScreenChromeValueProvider
          value={{
            ...chrome('ready'),
            get status() {
              return typeof status === 'string' ? status : status();
            },
          }}
        >
          <DeferredFallback value={() => <div data-testid="app-loading" />}>
            <SpaceScreenFrame>{screen()}</SpaceScreenFrame>
          </DeferredFallback>
        </SpaceScreenChromeValueProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

function byTestId(container: HTMLElement, id: string): Element | null {
  return container.querySelector(`[data-testid="${id}"]`);
}

// regression: space-root-no-way-out
test('at the space’s root back leads to Spaces and says so, over the screen', () => {
  const { container } = renderFrame('ready', () => (
    <StackVertical testId="games">{null}</StackVertical>
  ));
  const back = byTestId(container, Handles.spaceBackToSpaces);
  expect(back?.getAttribute('aria-label')).toBe('Back to spaces');
  expect(byTestId(container, Handles.spaceTitle)?.textContent).toBe('Chess');
  const stage = container.querySelector('[data-space-row="stage"]');
  expect(stage?.contains(byTestId(container, 'games'))).toBe(true);
});

test('while the space is reached the stage loads under the space’s rows', () => {
  const { container } = renderFrame('loading', () => (
    <StackVertical testId="games">{null}</StackVertical>
  ));
  const stage = container.querySelector('[data-space-row="stage"]');
  expect(stage?.contains(byTestId(container, Handles.spaceLoading))).toBe(true);
  expect(byTestId(container, Handles.spaceClose)).not.toBeNull();
  expect(byTestId(container, 'games')).toBeNull();
});

test('a screen that draws its own shell is rendered bare, once', () => {
  const { container } = renderFrame('ready', () => (
    <>
      <ClaimSpaceShell />
      <StackVertical testId="own-template">{null}</StackVertical>
    </>
  ));
  expect(container.querySelector('[data-space-row="stage"]')).toBeNull();
  expect(byTestId(container, 'own-template')).not.toBeNull();
});

test('a screen not on a template sits under the space’s top bar, with no row of people', () => {
  const { container } = renderFrame('ready', () => (
    <StackVertical testId="board">{null}</StackVertical>
  ));
  expect(container.querySelector('[data-space-row="people"]')).toBeNull();
  expect(
    container.querySelector('[data-component="SpacePeopleRow"]')
  ).toBeNull();
  expect(
    byTestId(container, Handles.spaceMembersButton)?.closest(
      '[data-space-row="tools"]'
    )
  ).not.toBeNull();
  const stage = container.querySelector('[data-space-row="stage"]');
  expect(stage?.getAttribute('data-scroll')).toBe('fixed');
  expect(stage?.contains(byTestId(container, 'board'))).toBe(true);
  expect(container.querySelector('h1, h2, [role="heading"]')).toBeNull();
  expect(byTestId(container, Handles.spaceTitle)?.textContent).toBe('Chess');
});

// regression: space-screen-code-loading-covers-space
test('while a screen in the space is still arriving, only the stage loads and the space’s rows stay', async () => {
  let arrive = (): void => {};
  const Board = deferredComponent(
    () =>
      new Promise<{ readonly Board: () => JSX.Element }>((resolve) => {
        arrive = () =>
          resolve({
            Board: () => <StackVertical testId="board">{null}</StackVertical>,
          });
      }),
    'Board'
  );
  const { container } = renderFrame('ready', () => <Board />);
  const stage = container.querySelector('[data-space-row="stage"]');
  const close = byTestId(container, Handles.spaceClose);
  expect(close).not.toBeNull();
  expect(stage?.contains(byTestId(container, Handles.spaceLoading))).toBe(true);
  arrive();
  await waitFor(() => expect(byTestId(container, 'board')).not.toBeNull());
  expect(byTestId(container, Handles.spaceLoading)).toBeNull();
  expect(
    container
      .querySelector('[data-space-row="stage"]')
      ?.contains(byTestId(container, 'board'))
  ).toBe(true);
  expect(byTestId(container, Handles.spaceClose)).toBe(close);
});

// regression: space-rows-remount-when-stage-changes
test('the space’s rows are the same rows when the stage goes from loading to ready', () => {
  const time = createHarnessClock();
  const [status, setStatus] = createSignal<SpaceDetailStatus>('loading');
  const { container } = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 800 }}>
        <SpaceScreenChromeValueProvider
          value={{
            ...chrome('ready'),
            get status() {
              return status();
            },
          }}
        >
          <SpaceScreenFrame>
            <StackVertical testId="games">{null}</StackVertical>
          </SpaceScreenFrame>
        </SpaceScreenChromeValueProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  const close = byTestId(container, Handles.spaceClose);
  expect(close).not.toBeNull();
  setStatus('ready');
  flush();
  expect(byTestId(container, 'games')).not.toBeNull();
  expect(byTestId(container, Handles.spaceClose)).toBe(close);
});

test('the same spinner and space bar stay visible until a game with its own shell finishes loading', async () => {
  const [status, setStatus] = createSignal<SpaceDetailStatus>('loading');
  const module = Promise.withResolvers<{ default: () => JSX.Element }>();
  const Board = deferredComponent(() => module.promise);
  const view = renderFrame(status, () => (
    <>
      <ClaimSpaceShell />
      <Board />
    </>
  ));
  const spinner = view.getByTestId(Handles.spaceLoading);
  const close = view.getByTestId(Handles.spaceClose);
  setStatus('ready');
  flush();
  expect(view.queryByTestId('app-loading')).toBeNull();
  expect(view.queryByTestId(Handles.spaceLoading)).toBe(spinner);
  expect(view.queryByTestId(Handles.spaceClose)).toBe(close);
  module.resolve({ default: () => <div data-testid="chess-board" /> });
  await waitFor(() => expect(view.queryByTestId('chess-board')).not.toBeNull());
  expect(view.queryByTestId(Handles.spaceLoading)).toBeNull();
  expect(view.container.querySelector('[data-space-row="stage"]')).toBeNull();
});
