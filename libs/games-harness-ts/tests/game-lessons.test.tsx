import { expect, test } from 'bun:test';
import type { GameClientRegistration } from '@libs/game-menu-client-ts/game-client';
import { GameHomeScreenView } from '@libs/game-menu-client-ts/game-home-screen-view';
import type { GameMenuPlace } from '@libs/game-menu-client-ts/game-menu-places';
import { GAME_CLIENT_DEFINITIONS } from '@libs/games-client-ts/game-plugins.client';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import type { ClassroomProgress } from '@libs/how-to-play-client-ts/classroom';
import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import {
  AudioPlaybackProvider,
  SoundsPreferenceProvider,
} from '@pkgs/sounds-client-ts/solid';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import type { SpeakingAvatarSpeaker } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { createSolidDomDriver } from '@pkgs/ui-testing-solid-dom-client-ts/solid-dom-driver';
import { createSignal } from 'solid-js';
import { practiceControls, previewWallWithKeyboard } from './lesson-controls';
import { present } from './present-value';

function memoryProgress(initial: readonly string[] = []): {
  readonly progress: ClassroomProgress;
  readonly saved: Set<string>;
} {
  const saved = new Set<string>(initial);
  const [version, setVersion] = createSignal(0);
  return {
    saved,
    progress: {
      completed: (id) => {
        version();
        return saved.has(id);
      },
      finish: (id) => {
        saved.add(id);
        setVersion((n) => n + 1);
      },
    },
  };
}

function LessonMenu(props: {
  game: GameClientRegistration;
  speaker: SpeakingAvatarSpeaker | undefined;
  kv: KvImplInMemory;
  progress: ClassroomProgress | undefined;
  place: GameMenuPlace;
  onOpen: (place: GameMenuPlace) => void;
  i18n: ReturnType<typeof setupI18n>;
  clock: ReturnType<typeof createHarnessClock>['clock'];
  timers: ReturnType<typeof createHarnessClock>['timers'];
}) {
  return (
    <I18nProvider i18n={props.i18n}>
      <ClockProvider clock={props.clock} timers={props.timers}>
        <ThemeProvider
          fixedLayout={{
            width: props.game.family === 'light-cycles' ? 390 : 1440,
            height: 900,
          }}
        >
          <SurfaceStackProvider>
            <AudioPlaybackProvider value={createInMemoryAudioPlaybackPort()}>
              <KvProvider value={props.kv}>
                <SoundsPreferenceProvider>
                  <GameHomeScreenView
                    gameId={props.game.id}
                    speaker={props.speaker}
                    progress={props.progress}
                    title={props.game.title}
                    tile={props.game.motif}
                    subtitle={props.game.caption}
                    choices={[]}
                    onChoose={() => {
                      throw new Error('Unexpected shared game screen');
                    }}
                    lesson={props.game.lesson}
                    place={props.place}
                    onOpen={props.onOpen}
                  />
                </SoundsPreferenceProvider>
              </KvProvider>
            </AudioPlaybackProvider>
          </SurfaceStackProvider>
        </ThemeProvider>
      </ClockProvider>
    </I18nProvider>
  );
}

function mountMenu(
  game: GameClientRegistration,
  speaker?: SpeakingAvatarSpeaker,
  kv = new KvImplInMemory(),
  progress?: ClassroomProgress
) {
  const { clock, timers } = createHarnessClock();
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  return createSolidDomDriver({
    clock,
    pump: async () => {
      clock.advance(10);
      await Promise.resolve();
    },
    harness: {
      createRoot: () => () => {
        const [place, setPlace] = createSignal<GameMenuPlace>({
          screen: 'home',
        });
        return (
          <LessonMenu
            game={game}
            speaker={speaker}
            kv={kv}
            progress={progress}
            place={place()}
            onOpen={setPlace}
            i18n={i18n}
            clock={clock}
            timers={timers}
          />
        );
      },
    },
  });
}

// regression: quoridor-how-to-play-only-text
test.each(GAME_CLIENT_DEFINITIONS.map((game) => [game.id, game] as const))(
  '%s offers guided lessons and skill checks, replays cleanly, and returns to its syllabus',
  async (id, game) => {
    const definition = GAME_DEFINITIONS.find((entry) => entry.id === id);
    await definition?.turnGame?.rules.prepare?.();
    const lesson = present(game.lesson, `${id} lesson`);
    expect(lesson.some((step) => step.challenge === undefined)).toBe(true);
    expect(lesson.some((step) => step.challenge !== undefined)).toBe(true);
    expect(new Set(lesson.map((step) => step.id)).size).toBe(lesson.length);
    const ui = mountMenu(game);
    try {
      await ui.launch();
      await ui.get('game-choice-how-to-play').tap();
      await ui.get('practice-lesson-1').tap();
      const actions = practiceControls[id];
      expect(actions?.length).toBe(lesson.length);
      // regression: lesson-read-before-deferred-board-loads
      await ui.get('practice-prompt').wait('visible');
      const first = await ui.get('practice-prompt').text();
      expect(first).toBeTruthy();
      for (const action of present(actions, 'actions')) {
        expect(await ui.get('practice-next').isVisible()).toBe(false);
        await action(ui);
        await ui.get('practice-next').tap();
      }
      expect(await ui.get('practice-lesson-1').text()).toContain('Completed');
      expect(await ui.get('practice-course-complete').isVisible()).toBe(true);
      await ui.get('practice-lesson-1').tap();
      expect(await ui.get('practice-prompt').text()).toBe(first);
      expect(await ui.get('practice-next').isVisible()).toBe(false);
      await ui.get('practice-syllabus').key('enter');
      expect(await ui.get('practice-lesson-1').isVisible()).toBe(true);
    } finally {
      await ui.close();
    }
  },
  15_000
);

// regression: quoridor-lesson-wall-controls
test('retrying a Quoridor wall discards the preview and lets the player place it', async () => {
  const game = present(
    GAME_CLIENT_DEFINITIONS.find((client) => client.id === 'quoridor'),
    "GAME_CLIENT_DEFINITIONS.find( (client) => client.id === 'quoridor' )"
  );
  const ui = mountMenu(game);
  try {
    await ui.launch();
    await ui.get('game-choice-how-to-play').tap();
    await ui.get('practice-lesson-1').tap();
    await ui.get('practice-board-action-e2').key('enter');
    await ui.get('practice-next').tap();
    await previewWallWithKeyboard(ui);
    expect(await ui.get('practice-board-wall-commit').isVisible()).toBe(true);
    await ui.get('practice-retry').tap();
    expect(await ui.get('practice-board-wall-commit').isVisible()).toBe(false);
    expect(await ui.get('practice-prompt').text()).toContain(
      'gap above the right half of d6'
    );
    expect(await ui.get('practice-next').isVisible()).toBe(false);
    await previewWallWithKeyboard(ui);
    await ui.get('practice-board-wall-commit').key('enter');
    for (const cell of ['d6', 'e6']) {
      expect(
        await ui.get(`practice-board-action-${cell}`).attribute('data-edge-top')
      ).toBe('true');
    }
    await ui.get('practice-next').key('enter');
    expect(await ui.get('practice-prompt').text()).toContain('Move to e9');
  } finally {
    await ui.close();
  }
});

type LessonUi = ReturnType<typeof mountMenu>;
type SpokenLine = () => { text: string; enabled: boolean };

async function playGuidedKnight(ui: LessonUi, speech: SpokenLine) {
  await ui.launch();
  await ui.get('game-choice-how-to-play').tap();
  await ui.get('practice-lesson-3').tap();
  await ui.get('practice-prompt').wait('visible');
  expect(speech().text).toContain('Knights jump');
  await ui.get('practice-board-square-b1').key('enter');
  expect(speech().text).toContain('Start with the piece on g1');
  await ui.get('practice-board-square-c3').key('enter');
  expect(speech().text).toContain('Try again');
  expect(await ui.get('practice-next').isVisible()).toBe(false);
  await ui.get('practice-board-square-g1').key('enter');
  expect(speech().text).toContain('Now select f3');
  await ui.get('practice-prompt-mute').tap();
  expect(speech().enabled).toBe(false);
  await ui.get('practice-board-square-f3').key('enter');
  expect(speech().text).toContain('Your knight jumped');
  await ui.get('practice-syllabus').tap();
}

async function playKnightFork(ui: LessonUi, speech: SpokenLine) {
  await ui.get('practice-lesson-9').tap();
  expect(await ui.get('practice-hint').isVisible()).toBe(true);
  expect(speech().text).toContain('attacks Black’s queen and rook');
  await ui.get('practice-hint').tap();
  expect(await ui.get('practice-hint').isVisible()).toBe(false);
  expect(speech().text).toContain('Capture f7 with the knight on g5');
  await ui.get('practice-board-square-g5').key('enter');
  await ui.get('practice-board-square-f7').key('enter');
  expect(await ui.get('practice-next').isVisible()).toBe(false);
  expect(speech().text).toContain('Capture the rook on h8');
  await ui.get('practice-board-square-f7').key('enter');
  await ui.get('practice-board-square-h8').key('enter');
  expect(speech().text).toContain('You won the rook');
  expect(await ui.get('practice-next').isVisible()).toBe(true);
}

async function expectRememberedLessons(
  game: GameClientRegistration,
  kv: KvImplInMemory,
  saved: ReadonlySet<string>
) {
  const reopened = mountMenu(
    game,
    undefined,
    kv,
    memoryProgress([...saved]).progress
  );
  try {
    await reopened.launch();
    await reopened.get('game-choice-how-to-play').tap();
    await reopened
      .get('practice-lesson-3')
      .expect.text('Completed', { exact: false });
    await reopened
      .get('practice-lesson-9')
      .expect.text('Completed', { exact: false });
    expect(await reopened.get('practice-lesson-1').text()).not.toContain(
      'Completed'
    );
  } finally {
    await reopened.close();
  }
}

test('the chess coach guides piece selection, reveals skill-check hints on demand, runs multi-move forks, and remembers finished lessons', async () => {
  const game = present(
    GAME_CLIENT_DEFINITIONS.find((client) => client.id === 'chess'),
    'chess'
  );
  const kv = new KvImplInMemory();
  const store = memoryProgress();
  let speech: Parameters<SpeakingAvatarSpeaker>[0] = () => ({
    text: '',
    enabled: false,
  });
  const ui = mountMenu(
    game,
    (args) => {
      speech = args;
      return { isLoading: () => false, isSpeaking: () => false };
    },
    kv,
    store.progress
  );
  try {
    await playGuidedKnight(ui, () => speech());
    await playKnightFork(ui, () => speech());
  } finally {
    await ui.close();
  }
  await expectRememberedLessons(game, kv, store.saved);
});
