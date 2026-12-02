import { expect, test } from 'bun:test';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ChessBoard } from '@pkgs/chess-board-root-client-ts/chess-board';
import type {
  ChessBoardArrival,
  ChessBoardProps,
} from '@pkgs/chess-board-root-shared-ts/chess-board-types';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { AudioPlaybackProvider } from '@pkgs/sounds-client-ts/solid';
import { chessSoundUrls } from '@pkgs/sounds-shared-ts/chess-sound-urls';
import type { AudioPlaybackPort } from '@pkgs/sounds-shared-ts/ports';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { createSignal, flush } from 'solid-js';
import { noopAudio } from './board-fixture';

const BEFORE_MATE =
  'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const MATE =
  'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4';
const SETTLE_MS = 1_000;

function recordingAudio() {
  const base = noopAudio();
  const played: unknown[] = [];
  const port: AudioPlaybackPort = {
    ...base,
    createPlayer(source) {
      return {
        ...base.createPlayer(source),
        play: () => {
          played.push(source);
        },
      };
    },
  };
  return { port, played };
}

async function settled(advance: (ms: number) => void): Promise<void> {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
  advance(SETTLE_MS);
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

function mount(
  props: Partial<ChessBoardProps>,
  audio = recordingAudio(),
  harness = createHarnessClock()
) {
  const rendered = renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <ThemeProvider>
        <AudioPlaybackProvider value={audio.port}>
          <ChessBoard size={320} {...props} />
        </AudioPlaybackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return {
    played: audio.played,
    unmount: rendered.unmount,
    settle: () => settled(harness.clock.advance),
  };
}

const arrivalOfMate = (): ChessBoardArrival => ({
  before: BEFORE_MATE,
  after: MATE,
});
const sameFamily = (fen: string, arrival: ChessBoardArrival) => ({
  fen,
  arrival,
});

test('a board opened by the move that ended the game plays that move and its check, never the end', async () => {
  const arrival = arrivalOfMate();
  const board = mount({ ...sameFamily(MATE, arrival), endSound: false });
  await board.settle();
  expect(board.played).toEqual([chessSoundUrls.capture, chessSoundUrls.check]);
  board.unmount();
});

test('an arrival is heard once however many boards open on it', async () => {
  const audio = recordingAudio();
  const arrival = arrivalOfMate();
  const first = mount(sameFamily(MATE, arrival), audio);
  await first.settle();
  first.unmount();
  const second = mount(sameFamily(MATE, arrival), audio);
  await second.settle();
  expect(audio.played.filter((s) => s === chessSoundUrls.capture)).toHaveLength(
    1
  );
  second.unmount();
});

test('an arrival that is not the position shown makes no sound', async () => {
  const arrival = arrivalOfMate();
  const board = mount(sameFamily(BEFORE_MATE, arrival));
  await board.settle();
  expect(board.played).toEqual([]);
  board.unmount();
});

test('a board with sound off makes no sound for an arrival', async () => {
  const arrival = arrivalOfMate();
  const board = mount({ ...sameFamily(MATE, arrival), sound: false });
  await board.settle();
  expect(board.played).toEqual([]);
  board.unmount();
});

test('a board opened on a position with no arrival is silent', async () => {
  const board = mount({ fen: MATE });
  await board.settle();
  expect(board.played).toEqual([]);
  board.unmount();
});

function watchedMate(endSound: boolean | undefined) {
  const [fen, setFen] = createSignal(BEFORE_MATE);
  const board = mount({
    get fen() {
      return fen();
    },
    ...(endSound === undefined ? {} : { endSound }),
  });
  return {
    board,
    mate() {
      setFen(MATE);
      flush();
    },
  };
}

test('a board that sees the game end on its own plays the end by default', async () => {
  const watched = watchedMate(undefined);
  watched.mate();
  await watched.board.settle();
  expect(watched.board.played).toEqual([
    chessSoundUrls.capture,
    chessSoundUrls.check,
    chessSoundUrls.gameEnd,
  ]);
  watched.board.unmount();
});

test('a board told a parent speaks the end plays the move and check but not the end', async () => {
  const watched = watchedMate(false);
  watched.mate();
  await watched.board.settle();
  expect(watched.board.played).toEqual([
    chessSoundUrls.capture,
    chessSoundUrls.check,
  ]);
  watched.board.unmount();
});
