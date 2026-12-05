// @io-wall-ok clock timers
import './styles.css';
import { setupI18n } from '@lingui/core';
import type { Square } from '@pkgs/chess-board-core-shared-ts/types';
import {
  BoardMotionProvider,
  createWallMotionEnvironment,
} from '@pkgs/chess-board-root-client-ts/board-motion-context';
import { ChessBoard } from '@pkgs/chess-board-root-client-ts/chess-board';
import type { ChessBoardProps } from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { AudioPlaybackProvider } from '@pkgs/sounds-client-ts/solid';
import { renderApplication } from '@pkgs/ui-root-client-ts/render-application';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { createRoot, createSignal, Show } from 'solid-js';
import { ChessBoardBenchPage } from './chess-board-bench-page';
import { installMotionPreference } from './motion-preference';
import { INITIAL } from './positions';
import { createRecordingAudio } from './recording-audio';

const [config, setConfig] = createRoot(() =>
  createSignal<ChessBoardProps>({
    fen: INITIAL,
    size: 320,
    sound: false,
    highlightLastMove: false,
  })
);
const { clock, timers } = createHarnessClock();
const audio = createRecordingAudio();
const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
const root = document.getElementById('example');
if (root === null) throw new Error('Missing example host');
const reducedMotion = installMotionPreference();
const [lowEnd, setLowEnd] = createRoot(() => createSignal(false));
function exampleMotion() {
  const native = createWallMotionEnvironment();
  return {
    ...native,
    get lowEnd() {
      return lowEnd();
    },
  };
}
function mount(container: HTMLElement, benchmark = false) {
  return renderApplication(
    () => (
      <I18nProvider i18n={i18n}>
        <ClockProvider clock={clock} timers={timers}>
          <ThemeProvider>
            <AudioPlaybackProvider value={audio.port}>
              <BoardMotionProvider value={exampleMotion()}>
                <Show
                  when={benchmark}
                  fallback={
                    <ChessBoard
                      {...config()}
                      dataSet={{ testid: 'browser-board' }}
                    />
                  }
                >
                  <ChessBoardBenchPage />
                </Show>
              </BoardMotionProvider>
            </AudioPlaybackProvider>
          </ThemeProvider>
        </ClockProvider>
      </I18nProvider>
    ),
    container
  );
}
function createBoardSlot(container: HTMLElement) {
  let dispose = mount(container);
  return {
    unmount() {
      dispose();
    },
    mountBoard(benchmark = false) {
      dispose = mount(container, benchmark);
    },
  };
}
const boardSlot = createBoardSlot(root);

function host(): HTMLElement {
  const board = document.querySelector<HTMLElement>(
    '[data-testid="browser-board"]'
  );
  if (board === null) throw new Error('Board did not mount');
  return board;
}
function tap(square: Square): void {
  const button = host().querySelector<HTMLElement>(`[data-square="${square}"]`);
  if (button === null) throw new Error(`Missing square ${square}`);
  const box = button.getBoundingClientRect();
  tapAt(box.left + box.width / 2, box.top + box.height / 2);
}

function tapAt(clientX: number, clientY: number): void {
  const board = host();
  for (const type of ['pointerdown', 'pointerup'])
    board.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        clientX,
        clientY,
      })
    );
}
function freeze(ms: number): void {
  for (const animation of document.getAnimations()) {
    animation.pause();
    animation.currentTime = ms;
  }
}
const api = {
  benchmark() {
    boardSlot.unmount();
    clock.advance(1000);
    audio.clear();
    boardSlot.mountBoard(true);
  },
  sounds: audio.played,
  configure(patch: ChessBoardProps) {
    setConfig((prev) => ({ ...prev, ...patch }));
  },
  reset(next: ChessBoardProps) {
    boardSlot.unmount();
    setLowEnd(false);
    reducedMotion(false);
    setConfig({
      fen: INITIAL,
      size: 320,
      sound: false,
      highlightLastMove: false,
      ...next,
      fenSyncKey: (config().fenSyncKey ?? 0) + 1,
    });
    clock.advance(1000);
    boardSlot.mountBoard();
    host().focus();
  },
  tap,
  tapAt,
  move(from: Square, to: Square) {
    tap(from);
    tap(to);
    freeze(0);
  },
  freeze,
  lowEndDevice: setLowEnd,
  reducedMotion,
  play() {
    for (const animation of document.getAnimations()) {
      animation.currentTime = 0;
      animation.play();
    }
  },
  advance: (ms: number) => clock.advance(ms),
  parent(width: number, scale = 1) {
    root.style.width = `${width}px`;
    root.style.transform = `scale(${scale})`;
  },
  now: () => performance.now(),
  paint: () =>
    new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
};
declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions
  interface Window {
    boardExample: typeof api;
    boardExampleLoaded: () => void;
    boardExampleReady: Promise<void>;
  }
}
window.boardExample = api;
window.boardExampleLoaded();
export type BrowserExample = typeof api;
