import { i18n as globalI18n, setupI18n } from '@lingui/core';
import { compileMessage } from '@lingui/message-utils/compileMessage';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DesignSystemProvider } from '@pkgs/design-system-client-ts/design-system-provider';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  type AppRouter,
  StaticAppRouterProvider,
} from '@pkgs/ui-root-client-ts/app-router';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import type { JSX } from '@solidjs/web';
import { createEffect, onCleanup, Show } from 'solid-js';
import { addons } from 'storybook/preview-api';
import { fn } from 'storybook/test';
import { createJSXDecorator, type Preview } from 'storybook-solidjs-vite';
import { applyDecorators as applySolidDecorators } from 'storybook-solidjs-vite/renderer/solid-next';
import '@pkgs/ui-root-client-ts/fonts';
import '@pkgs/ui-root-client-ts/application.css';
import { backgrounds, viewports } from './preview-options';
import { loadStoryCode } from './story-code';
import { loadStoryFonts } from './story-fonts';
import { storyReducedMotion } from './story-motion';
import { trackStoryReadiness } from './story-readiness';
import { untrackedStory } from './untracked-story';

globalI18n.setMessagesCompiler(compileMessage);
globalI18n.loadAndActivate({ locale: 'en', messages: {} });

function createStoryRouter(): AppRouter {
  return {
    push: fn().mockName('router.push'),
    replace: fn().mockName('router.replace'),
    back: fn().mockName('router.back'),
    canGoBack: () => false,
  };
}

type ProductShell = (props: {
  spaceDevice: unknown;
  story: () => JSX.Element;
  id: string;
  route: unknown;
}) => JSX.Element;

function isProductShell(annotation: unknown): annotation is ProductShell {
  return typeof annotation === 'function';
}

function withOptionalRouter(
  parameters: Record<string, unknown>,
  id: string,
  spaceDevice: unknown,
  story: () => JSX.Element
): JSX.Element {
  if (parameters['appRouter'] !== true) return story();
  const Shell = parameters['productShell'];
  if (!isProductShell(Shell))
    throw new Error('Product shell preview annotation is missing');
  return (
    <StaticAppRouterProvider router={createStoryRouter()}>
      <Show when={parameters['appFrame'] !== false} fallback={story()}>
        <div class="box h-dvh min-h-0" data-component="StoryAppViewport">
          <Shell
            story={story}
            id={id}
            route={parameters['storyRoute']}
            spaceDevice={spaceDevice}
          />
        </div>
      </Show>
    </StaticAppRouterProvider>
  );
}

function storyTheme(globals: Record<string, unknown>): ColorScheme {
  return globals['theme'] === 'light' ? 'light' : 'dark';
}

const withProviders = createJSXDecorator((Story, context) => {
  if (context.viewMode === 'story') {
    onCleanup(
      trackStoryReadiness(
        context.canvasElement,
        context.id,
        addons.getChannel()
      )
    );
  }
  const harness = createHarnessClock({ startMs: 1_700_000_000_000 });
  const advance = (event: Event): void => {
    const ms: unknown = 'detail' in event ? event.detail : undefined;
    if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0)
      harness.clock.advance(ms);
  };
  context.canvasElement.addEventListener('advance-story-time', advance);
  onCleanup(() =>
    context.canvasElement.removeEventListener('advance-story-time', advance)
  );
  createEffect(
    () => Number(context.globals['timeStep'] ?? 0),
    (ms) => {
      if (Number.isFinite(ms) && ms > 0) harness.clock.advance(ms);
    }
  );
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  i18n.setMessagesCompiler(compileMessage);
  return (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <DesignSystemProvider
          colorScheme={storyTheme(context.globals)}
          reducedMotion={storyReducedMotion(context.globals)}
          transparent={context.parameters['appRouter'] !== true}
        >
          <SurfaceStackProvider>
            <ToastProvider>
              {withOptionalRouter(
                context.parameters,
                context.id,
                context.globals['spaceDevice'],
                () => (
                  <Story />
                )
              )}
            </ToastProvider>
          </SurfaceStackProvider>
        </DesignSystemProvider>
      </ClockProvider>
    </I18nProvider>
  );
});

export default {
  decorators: [withProviders],
  applyDecorators: (story, decorators) =>
    untrackedStory(applySolidDecorators(story, decorators)),
  loaders: [
    async () => {
      await loadStoryFonts(document.fonts);
      return {};
    },
    async () => {
      await loadStoryCode();
      return {};
    },
  ],
  initialGlobals: {
    theme: 'dark',
    spaceGame: 'light-cycles',
    spaceRole: 'guest',
    spaceDevice: 'host',
    motion: 'reduced',
    timeStep: '0',
    backgrounds: { value: 'canvas', grid: false },
    a11y: { manual: true },
    measureEnabled: false,
    outline: false,
  },
  globalTypes: {
    spaceDevice: {
      description: 'Device mode on game screens',
      toolbar: {
        icon: 'mobile',
        items: [
          { value: 'host', title: 'Host · one device' },
          { value: 'control', title: 'Host · in control' },
          { value: 'mirror', title: 'Host · spectating' },
          { value: 'guest', title: 'Guest · active' },
          { value: 'guestMirror', title: 'Guest · spectating' },
          { value: 'hostOffline', title: 'Guest · host offline' },
          { value: 'guestOffline', title: 'Host · guest disconnected' },
        ],
      },
    },
    theme: {
      description: 'Color scheme for the design system preview',
      toolbar: {
        icon: 'mirror',
        items: [
          { value: 'dark', title: 'Dark' },
          { value: 'light', title: 'Light' },
        ],
      },
    },
    timeStep: {
      description: 'Advance virtual time without wall timers',
      toolbar: {
        icon: 'timer',
        items: [
          { value: '0', title: 'Paused' },
          { value: '1000', title: 'Advance 1 second' },
          { value: '5000', title: 'Advance 5 seconds' },
        ],
      },
    },
    motion: {
      description: 'Reduced for stable screenshots; system follows the browser',
      toolbar: { icon: 'play', items: ['reduced', 'system'] },
    },
    spaceGame: {
      description: 'Game shown by the Space screen stories',
      toolbar: {
        icon: 'component',
        items: [
          { value: 'light-cycles', title: 'Light Cycles' },
          { value: 'chess', title: 'Chess' },
          { value: 'hearts', title: 'Hearts' },
          { value: 'battleship', title: 'Battleship' },
          { value: 'word-tiles', title: 'Word Tiles' },
        ],
      },
    },
    spaceRole: {
      description: 'Who is looking at the Space screen stories',
      toolbar: {
        icon: 'user',
        items: [
          { value: 'host', title: 'Host' },
          { value: 'guest', title: 'Guest' },
        ],
      },
    },
  },
  parameters: {
    layout: 'fullscreen',
    a11y: { test: 'error' },
    controls: { expanded: true, sort: 'requiredFirst' },
    backgrounds,
    options: {
      storySort: {
        method: 'alphabetical',
        locales: 'en-US',
        order: [
          'Start here',
          'Screens',
          ['Space'],
          'Templates',
          'Organisms',
          'Molecules',
          'Atoms',
          'Foundations',
        ],
      },
    },
    viewport: { options: viewports },
  },
} satisfies Preview;
