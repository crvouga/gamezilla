import { i18n as globalI18n, setupI18n } from '@lingui/core';
import { compileMessage } from '@lingui/message-utils/compileMessage';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DesignSystemProvider } from '@pkgs/design-system-client-ts/design-system-provider';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  SPACE_STORY_VIEWPOINT_GLOBAL,
  SPACE_STORY_VIEWPOINT_TOOLBAR,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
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
import '@pkgs/ui-root-client-ts/social-sign-in-button/google-font.css';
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
  spaceViewpoint: unknown;
  story: () => JSX.Element;
  id: string;
  route: unknown;
  args: unknown;
}) => JSX.Element;

function isProductShell(annotation: unknown): annotation is ProductShell {
  return typeof annotation === 'function';
}

type ShellStory = {
  readonly id: string;
  readonly spaceViewpoint: unknown;
  readonly args: unknown;
};

function withOptionalRouter(
  parameters: Record<string, unknown>,
  shellStory: ShellStory,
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
            id={shellStory.id}
            route={parameters['storyRoute']}
            spaceViewpoint={shellStory.spaceViewpoint}
            args={shellStory.args}
          />
        </div>
      </Show>
    </StaticAppRouterProvider>
  );
}

function storyTheme(globals: Record<string, unknown>): ColorScheme {
  return globals['theme'] === 'light' ? 'light' : 'dark';
}

function fillStoryViewport(canvas: HTMLElement, layout: unknown): void {
  const fill = layout === undefined || layout === 'fullscreen';
  canvas.style.display = fill ? 'flex' : '';
  canvas.style.flexDirection = fill ? 'column' : '';
  canvas.style.minHeight = fill ? '100dvh' : '';
}

const withProviders = createJSXDecorator((Story, context) => {
  if (context.viewMode === 'story') {
    fillStoryViewport(context.canvasElement, context.parameters['layout']);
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
                {
                  id: context.id,
                  spaceViewpoint: context.globals[SPACE_STORY_VIEWPOINT_GLOBAL],
                  args: context.args,
                },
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
    [SPACE_STORY_VIEWPOINT_GLOBAL]: 'host',
    motion: 'reduced',
    timeStep: '0',
    backgrounds: { value: 'canvas', grid: false },
    a11y: { manual: true },
    measureEnabled: false,
    outline: false,
  },
  globalTypes: {
    [SPACE_STORY_VIEWPOINT_GLOBAL]: SPACE_STORY_VIEWPOINT_TOOLBAR,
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
