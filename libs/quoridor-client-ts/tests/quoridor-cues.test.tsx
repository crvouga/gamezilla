import { expect, test } from 'bun:test';
import { QuoridorBoard } from '@libs/quoridor-client-ts/quoridor-board';
import {
  encodeQuoridor,
  newQuoridor,
  playQuoridor,
} from '@libs/quoridor-shared-ts/quoridor';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  ThemeProvider,
  type UiCue,
  UiCueProvider,
} from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

function mount(listen: boolean) {
  const { clock, timers } = createHarnessClock();
  const [game, setGame] = createSignal(newQuoridor('classic'));
  const heard: UiCue[] = [];
  const play = (action: string) => {
    const next = playQuoridor(game(), action);
    if (!next) throw new Error('Board submitted illegal move ' + action);
    setGame(next);
  };
  const board = () => (
    <QuoridorBoard
      position={encodeQuoridor(game())}
      interactive
      testId="cue"
      orientation="white"
      sound={false}
      syncKey={0}
      setup={null}
      hand={null}
      commitment={null}
      committed={[]}
      onAction={play}
    />
  );
  const view = renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider>
        {listen ? (
          <UiCueProvider value={(cue) => heard.push(cue)}>
            {board()}
          </UiCueProvider>
        ) : (
          board()
        )}
      </ThemeProvider>
    </ClockProvider>
  ));
  const square = (id: string) => view.getByTestId('cue-action-' + id);
  square('a9').getBoundingClientRect = () => new DOMRect(0, 0, 40, 40);
  square('i1').getBoundingClientRect = () => new DOMRect(320, 320, 40, 40);
  const board_ = view.getByTestId('cue');
  const tap = (x: number, y: number) => {
    const contact = { pointerId: 1, button: 0, clientX: x, clientY: y };
    fireEvent.pointerDown(board_, contact);
    fireEvent.pointerUp(board_, contact);
    flush();
  };
  return { view, square, game, tap, heard };
}

test('releasing a gap leaves the committed wall cue to the game', () => {
  const { tap, heard, game } = mount(true);
  tap(148, 200);
  expect(game().actions).toEqual(['d4h']);
  expect(heard).toEqual([]);
});

test('stepping the pawn is a committed move the game cues, so the board is silent', () => {
  const { square, game, heard } = mount(true);
  fireEvent.click(square('e2'));
  flush();
  expect(game().actions).toEqual(['e2']);
  expect(heard).toEqual([]);
});

test('pressing a square the pawn cannot reach changes nothing and sounds nothing from the board', () => {
  const { square, game, heard } = mount(true);
  fireEvent.click(square('a1'));
  flush();
  expect(game().actions).toEqual([]);
  expect(heard).toEqual([]);
});

test('the magnifier ticks as it zooms in and again as it fits', () => {
  const { square, heard } = mount(true);
  fireEvent.click(square('e1'));
  fireEvent.click(square('e1'));
  expect(heard).toEqual(['tick', 'tick']);
});

test('without a sound theme the wall is still chosen and the pawn still steps', () => {
  const { square, tap, game, heard } = mount(false);
  tap(148, 200);
  fireEvent.click(square('e8'));
  flush();
  expect(game().actions).toEqual(['d4h', 'e8']);
  expect(heard).toEqual([]);
});

// regression: quoridor-magnifier-covers-corner-cell
test('pawn focus needs no separate magnifier and never plays a move', () => {
  const { view, square, game } = mount(true);
  expect(view.queryByTestId('cue-zoom')).toBeNull();
  fireEvent.click(square('e1'));
  expect(view.container.querySelector('[data-zoomed="true"]')).toBeTruthy();
  fireEvent.click(square('e1'));
  expect(view.container.querySelector('[data-zoomed="false"]')).toBeTruthy();
  expect(game().actions).toEqual([]);
  view.unmount();
});
