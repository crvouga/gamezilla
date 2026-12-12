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
import { GameCuePortProvider } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameCue } from '@pkgs/turn-game-shared-ts/game-cue';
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
  audio: ReturnType<typeof createInMemoryAudioPlaybackPort>;
  onCue: ((cue: GameCue) => void) | undefined;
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
            <AudioPlaybackProvider value={props.audio}>
              <KvProvider value={props.kv}>
                <SoundsPreferenceProvider>
                  <GameCuePortProvider
                    port={{ play: (cue) => props.onCue?.(cue) }}
                  >
                    <GameHomeScreenView
                      gameId={props.game.id}
                      speaker={props.speaker}
                      progress={props.progress}
                      cues={
                        props.game.puzzleContent?.cues ??
                        props.game.presentation?.cues
                      }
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
                  </GameCuePortProvider>
                </SoundsPreferenceProvider>
              </KvProvider>
            </AudioPlaybackProvider>
          </SurfaceStackProvider>
        </ThemeProvider>
      </ClockProvider>
    </I18nProvider>
  );
}

type MountMenuOptions = {
  readonly speaker?: SpeakingAvatarSpeaker | undefined;
  readonly kv?: KvImplInMemory | undefined;
  readonly progress?: ClassroomProgress | undefined;
  readonly audio?:
    | ReturnType<typeof createInMemoryAudioPlaybackPort>
    | undefined;
  readonly onCue?: ((cue: GameCue) => void) | undefined;
};

function mountMenu(
  game: GameClientRegistration,
  options: MountMenuOptions = {}
) {
  const kv = options.kv ?? new KvImplInMemory();
  const audio = options.audio ?? createInMemoryAudioPlaybackPort();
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
            speaker={options.speaker}
            kv={kv}
            progress={options.progress}
            audio={audio}
            onCue={options.onCue}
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
    expect(
      lesson.every((step) => (step.explanation?.().trim().length ?? 0) > 0)
    ).toBe(true);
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
        expect(await ui.get('practice-explanation').isVisible()).toBe(true);
        await action(ui);
        await ui.get('practice-complete-dialog').wait('visible');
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
  45_000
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
  await ui.get('practice-prompt-settings').tap();
  await ui.get('coach-mute').tap();
  await ui.get('coach-settings-close').tap();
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
  const reopened = mountMenu(game, {
    kv,
    progress: memoryProgress([...saved]).progress,
  });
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
  const ui = mountMenu(game, {
    speaker: (args) => {
      speech = args;
      return { isLoading: () => false, isSpeaking: () => false };
    },
    kv,
    progress: store.progress,
  });
  try {
    await playGuidedKnight(ui, () => speech());
    await playKnightFork(ui, () => speech());
  } finally {
    await ui.close();
  }
  await expectRememberedLessons(game, kv, store.saved);
});

test('connect-four retries a refuted drop, confirms a forced win and restores challenge progress', async () => {
  const game = present(
    GAME_CLIENT_DEFINITIONS.find((client) => client.id === 'connect-four'),
    'connect-four'
  );
  const store = memoryProgress();
  const cues: GameCue[] = [];
  const ui = mountMenu(game, {
    progress: store.progress,
    onCue: (cue) => cues.push(cue),
  });
  try {
    await ui.launch();
    await ui.get('game-choice-how-to-play').tap();
    await ui.get('practice-lesson-9').tap();
    await ui.get('practice-board-column-1').tap();
    await ui
      .get('practice-prompt')
      .expect.text('Yellow could win in column 4', { exact: false });
    expect(cues).toContain('puzzle-wrong');
    await ui.get('practice-hint').tap();
    expect(cues).toContain('puzzle-hint');
    await ui.get('practice-board-column-4').tap();
    await ui.get('practice-board-column-7').tap();
    expect(store.saved.size).toBe(0);
    await ui.get('practice-board-column-7').tap();
    await ui.get('practice-complete-dialog').wait('visible');
    expect(cues).toContain('puzzle-solved');
    expect([...store.saved]).toEqual(['edge-finish']);
  } finally {
    await ui.close();
  }
  const reopened = mountMenu(game, {
    progress: memoryProgress([...store.saved]).progress,
  });
  try {
    await reopened.launch();
    await reopened.get('game-choice-how-to-play').tap();
    await reopened
      .get('practice-lesson-9')
      .expect.text('Completed', { exact: false });
    expect(await reopened.get('practice-lesson-8').text()).not.toContain(
      'Completed'
    );
  } finally {
    await reopened.close();
  }
});

test('game lessons play board sounds and game cues on moves and completion', async () => {
  const connectFour = present(
    GAME_CLIENT_DEFINITIONS.find((client) => client.id === 'connect-four'),
    'connect-four'
  );
  const cues: GameCue[] = [];
  const connectFourUi = mountMenu(connectFour, {
    onCue: (cue) => cues.push(cue),
  });
  try {
    await connectFourUi.launch();
    await connectFourUi.get('game-choice-how-to-play').tap();
    await connectFourUi.get('practice-lesson-1').tap();
    await connectFourUi.get('practice-prompt').wait('visible');
    await connectFourUi.get('practice-board-column-4').tap();
    await connectFourUi.get('practice-complete-dialog').wait('visible');
    expect(cues).toContain('drop');
    expect(cues).toContain('land');
    expect(cues).toContain('puzzle-solved');
  } finally {
    await connectFourUi.close();
  }

  const chess = present(
    GAME_CLIENT_DEFINITIONS.find((client) => client.id === 'chess'),
    'chess'
  );
  const chessAudio = createInMemoryAudioPlaybackPort();
  const chessCues: GameCue[] = [];
  const chessUi = mountMenu(chess, {
    audio: chessAudio,
    onCue: (cue) => chessCues.push(cue),
  });
  try {
    await chessUi.launch();
    await chessUi.get('game-choice-how-to-play').tap();
    await chessUi.get('practice-lesson-1').tap();
    await chessUi.get('practice-prompt').wait('visible');
    const playsBefore = chessAudio.playedSources().length;
    await chessUi.get('practice-board-square-e2').key('enter');
    await chessUi.get('practice-board-square-e4').key('enter');
    await chessUi.get('practice-complete-dialog').wait('visible');
    const playsAfter = chessAudio.playedSources().length;
    expect(playsAfter).toBeGreaterThan(playsBefore);
    expect(chessCues).toContain('puzzle-solved');
  } finally {
    await chessUi.close();
  }
});

test('Quoridor Hill compares all four routes and lets South rewind a complete round', async () => {
  const game = present(
    GAME_CLIENT_DEFINITIONS.find((client) => client.id === 'quoridor-hill'),
    'Quoridor Hill'
  );
  const ui = mountMenu(game);
  try {
    await ui.launch();
    await ui.get('game-choice-how-to-play').tap();
    await ui.get('practice-lesson-7').tap();
    await ui.get('compare-routes').tap();
    await ui.get('route-2').tap();
    await ui.get('practice-board-coordinates').key('enter');
    await ui.get('practice-board-mode-h').tap();
    await ui.get('practice-board-action-e5h').tap();
    expect(await ui.get('route-2').text()).toContain('2→6');
    expect(await ui.get('route-3').text()).not.toContain('→');
    await ui.get('practice-board-action-f5h').tap();
    await ui.get('practice-board-wall-undo').tap();
    expect(await ui.get('route-2').text()).toContain('2→6');
    await ui.get('practice-board-wall-commit').tap();
    await ui.get('practice-next').tap();
    await ui.get('practice-board-coordinates').key('enter');
    await ui.get('practice-board-mode-v').tap();
    await ui.get('practice-board-action-d5v').tap();
    await ui.get('practice-board-wall-commit').tap();
    await ui.get('undo-round').tap();
    expect(await ui.get('undo-round').isVisible()).toBe(false);
    expect(
      await ui.get('practice-board-action-d5').attribute('data-edge-right')
    ).toBe('false');
  } finally {
    await ui.close();
  }
});
