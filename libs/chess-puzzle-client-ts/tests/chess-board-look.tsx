import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import {
  chessBoardLayerTestId,
  parseChessBoardPaint,
} from '@pkgs/chess-board-core-shared-ts/probe';
import { BoardMotionProvider } from '@pkgs/chess-board-root-client-ts/board-motion-context';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import {
  booleanKvCodec,
  enumKvCodec,
} from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { AudioPlaybackProvider } from '@pkgs/sounds-client-ts/solid';
import { createInMemoryAudioPlaybackPort } from '@pkgs/sounds-shared-ts/in-memory-audio-playback-port';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, flush } from 'solid-js';
import {
  chessAnimation,
  chessAutoQueen,
  chessCoordinates,
  chessLastMove,
  chessLegalMoves,
} from '../src/chess-board-preferences';
import { ChessPuzzleBoard } from '../src/chess-puzzle-board';

export type Saved = {
  readonly coordinates?: boolean;
  readonly lastMove?: boolean;
  readonly legalMoves?: boolean;
  readonly autoQueen?: boolean;
  readonly animation?: 'normal' | 'fast' | 'off';
};

const TEST_ID = 'look-board';
const LAYOUT_EVENT = 'ui-testing:element-layout';
const SETTLE_TICKS = 8;
const BOARD_PX = 320;
const RANKS = 8;
const CELL = BOARD_PX / RANKS;
const FILE_A = 97;
const RANK_1 = 49;
const VALUE = asKeyword('ui.prefs/value');
const SPEEDS = chessAnimation.options.map((option) => option.key);

function record(
  saved: Map<Keyword, KvRecord>,
  key: Keyword,
  value: boolean
): void {
  saved.set(key, booleanKvCodec(VALUE).encode(value));
}

function savedRecords(saved: Saved): Map<Keyword, KvRecord> {
  const records = new Map<Keyword, KvRecord>();
  const toggles = [
    [chessCoordinates, saved.coordinates],
    [chessLastMove, saved.lastMove],
    [chessLegalMoves, saved.legalMoves],
    [chessAutoQueen, saved.autoQueen],
  ] as const;
  for (const [preference, value] of toggles)
    if (value !== undefined) record(records, preference.storageKey, value);
  if (saved.animation !== undefined)
    records.set(
      chessAnimation.storageKey,
      enumKvCodec(VALUE, SPEEDS).encode(saved.animation)
    );
  return records;
}

export function memoryKv(initial: Map<Keyword, KvRecord>): Kv {
  const kept = new Map(initial);
  const kv: Kv = {
    get: (key: Keyword) => Promise.resolve(kept.get(key) ?? null),
    put: (key: Keyword, value: KvRecord) => {
      kept.set(key, value);
      return Promise.resolve();
    },
    zap: (key: Keyword) => {
      kept.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}

export type BoardKind = 'puzzle-play' | 'puzzle-review';

export type OpenOptions = {
  readonly kind: BoardKind;
  readonly saved: Saved;
  readonly position: string;
  readonly lastAction?: string;
  readonly moveMs?: number | null;
};

function gameProps(position: string, onAction: (action: string) => void) {
  return {
    position,
    orientation: 'white',
    interactive: true,
    sound: false,
    syncKey: 0,
    onAction,
    testId: TEST_ID,
    setup: null,
    hand: null,
    committed: [],
    commitment: null,
  } as const;
}

function BoardUnder(props: {
  readonly options: OpenOptions;
  readonly position: Accessor<string>;
  readonly onAction: (action: string) => void;
}): JSX.Element {
  return (
    <ChessPuzzleBoard
      {...gameProps(props.position(), props.onAction)}
      lastAction={props.options.lastAction ?? null}
      mode={props.options.kind === 'puzzle-play' ? 'play' : 'review'}
      size={BOARD_PX}
      animated
      moveMs={props.options.moveMs ?? null}
      marks={{ wrong: null, hint: null, solution: null }}
      suggestions={[]}
    />
  );
}

function slidingMotion(slides: number[]) {
  return {
    animate: (
      _element: Element,
      _from: string,
      _to: string,
      durationMs: number
    ) => {
      slides.push(durationMs);
      return { cancel: () => undefined, onFinish: () => undefined };
    },
    prefersReducedMotion: () => false,
    lowEnd: false,
    hidden: () => false,
    paintedTransform: (element: HTMLElement) => element.style.transform,
  };
}

function press(host: HTMLElement, square: string): void {
  const file = square.charCodeAt(0) - FILE_A;
  const rank = square.charCodeAt(1) - RANK_1;
  const at = {
    clientX: (file + 0.5) * CELL,
    clientY: (RANKS - 0.5 - rank) * CELL,
    bubbles: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
  };
  host.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }));
  host.dispatchEvent(new PointerEvent('pointerup', { ...at, buttons: 0 }));
  flush();
}

async function settle(): Promise<void> {
  for (let tick = 0; tick < SETTLE_TICKS; tick += 1) await Promise.resolve();
}

function sizeHost(container: HTMLElement): HTMLElement {
  const host = container.querySelector<HTMLElement>(
    `[data-testid="${TEST_ID}"]`
  );
  if (host === null) throw new Error('the board has no host');
  const rect = new DOMRect(0, 0, BOARD_PX, BOARD_PX);
  host.getBoundingClientRect = () => rect;
  host.dispatchEvent(new Event(LAYOUT_EVENT));
  return host;
}

export async function openBoard(options: OpenOptions) {
  const { clock, timers } = createHarnessClock();
  const slides: number[] = [];
  const actions: string[] = [];
  const [position, setPosition] = createSignal(options.position);
  const rendered = renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <KvProvider value={memoryKv(savedRecords(options.saved))}>
        <ThemeProvider>
          <AudioPlaybackProvider value={createInMemoryAudioPlaybackPort()}>
            <BoardMotionProvider value={slidingMotion(slides)}>
              <BoardUnder
                options={options}
                position={position}
                onAction={(action) => actions.push(action)}
              />
            </BoardMotionProvider>
          </AudioPlaybackProvider>
        </ThemeProvider>
      </KvProvider>
    </ClockProvider>
  ));
  await waitFor(() => {
    if (rendered.container.querySelector('[data-square]') === null)
      throw new Error('the board has not mounted');
  });
  const host = sizeHost(rendered.container);
  await settle();
  flush();
  return {
    container: rendered.container,
    actions,
    slides,
    layer: (): readonly string[] =>
      parseChessBoardPaint(
        rendered.container.querySelector(
          `[data-testid="${chessBoardLayerTestId(TEST_ID, 'squares')}"]`
        )?.textContent ?? ''
      ),
    coordinateLabels: (): number =>
      rendered.container.querySelectorAll('svg text').length,
    activate: (square: string): void => {
      press(host, square);
    },
    play(next: string): void {
      setPosition(next);
      flush();
    },
    unmount: rendered.unmount,
  };
}
