import { afterEach, expect, test } from 'bun:test';
import { FramePlayersView } from '@libs/game-session-client-ts/game-frame-table-view';
import type {
  FramePeople,
  FramePlaySeat,
  FrameTable,
} from '@libs/game-session-client-ts/game-frame-view-types';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen, within } from '@solidjs/testing-library';

afterEach(cleanup);

function seat(
  side: GameSide,
  own = false,
  clock: FramePlaySeat['clock'] = null
): FramePlaySeat {
  return {
    side,
    sideLabel: side,
    holder: { kind: 'person', person: side },
    plainName: own ? 'Avery with a very long player name' : `Player ${side}`,
    swatch: { mark: '●' },
    clock,
    stat: { label: 'Score', value: own ? '9999' : '1234' },
    state: null,
    standIn: false,
    committed: false,
    choosing: false,
    facts: ['7 tiles'],
    deciding: own,
    reclaim: false,
  };
}

function mount(
  count: number,
  viewer: GameSide | null,
  settings: {
    readonly compact?: boolean;
    readonly timed?: boolean;
    readonly people?: FramePeople;
  } = {}
): void {
  const { compact = true, timed = false } = settings;
  const time = createHarnessClock();
  const sides = ['black', 'red', 'blue'] as const;
  const table: FrameTable = {
    shape: count === 2 ? 'strip' : 'rail',
    near: seat('white', true, timed ? { value: '0:57', active: false } : null),
    others: sides
      .slice(0, count - 1)
      .map((side) =>
        seat(side, false, timed ? { value: '1:00', active: true } : null)
      ),
  };
  const common = {
    table,
    viewerSide: viewer,
    people: settings.people,
    onChoose: async () => undefined,
  };
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: compact ? 320 : 1440, height: 740 }}>
        <FramePlayersView {...common} />
        <div data-testid="word-board" />
      </ThemeProvider>
    </ClockProvider>
  ));
}

// regression: word-tiles-compact-local-score-below-board
test('a two-player phone table keeps the local score above the board, in one list', () => {
  mount(2, 'white');
  const own = screen.getByTestId('game-session-seat-near');
  expect(
    own.compareDocumentPosition(screen.getByTestId('word-board')) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(within(own).getByText('9999')).toBeInTheDocument();
  expect(within(own).getByText('You')).toBeInTheDocument();
  expect(
    document.querySelectorAll('[data-component="GamePlayerChip"]')
  ).toHaveLength(2);
});

// regression: word-tiles-compact-spectator-identity
test('Word Tiles compact spectators retain every score without claiming the nearest seat', () => {
  for (const count of [3, 4, 2]) {
    mount(count, null);
    expect(
      document.querySelectorAll('[data-component="GamePlayerChip"]')
    ).toHaveLength(count);
    expect(screen.queryByText('You')).toBeNull();
    expect(screen.getAllByTestId('game-session-seat-near')).toHaveLength(1);
    expect(
      screen.getByText('Avery with a very long player name')
    ).toBeInTheDocument();
    expect(screen.getByText('9999')).toBeInTheDocument();
    cleanup();
  }
});

test('every table is the same one list, the person first, on a phone and wide', () => {
  for (const compact of [true, false]) {
    mount(2, 'white', { compact });
    const lists = document.querySelectorAll(
      '[data-component="GamePlayerRail"]'
    );
    expect(lists).toHaveLength(1);
    const chips = [
      ...document.querySelectorAll('[data-component="GamePlayerChip"]'),
    ];
    expect(chips).toHaveLength(2);
    expect(chips[0]?.textContent).toContain('You');
    cleanup();
  }
});

test('all Word Tiles table sizes identify the seated viewer once beside every score', () => {
  for (const count of [2, 3, 4]) {
    mount(count, 'white');
    expect(screen.getAllByText('You')).toHaveLength(1);
    expect(screen.getAllByText('1234')).toHaveLength(count - 1);
    expect(screen.getByText('9999')).toBeInTheDocument();
    cleanup();
  }
});

// regression: word-tiles-active-own-chip-badge-contrast
test('the active own chip fills its You badge so it stays legible on the turn tint', () => {
  mount(2, 'white');
  const badge = within(screen.getByTestId('game-session-seat-near'))
    .getByText('You')
    .closest('[data-component="Badge"]');
  expect(badge?.getAttribute('data-tone')).toBe('solid');
});

// regression: word-tiles-compact-rail-hides-clock
test('a timed Word Tiles table on a phone shows every clock beside every score', () => {
  for (const count of [2, 3, 4]) {
    mount(count, 'white', { timed: true });
    expect(screen.getByTestId('game-session-white-clock').textContent).toBe(
      '0:57'
    );
    expect(screen.getByTestId('game-session-black-clock').textContent).toBe(
      '1:00'
    );
    expect(screen.getByText('9999')).toBeInTheDocument();
    expect(screen.getAllByText('1234')).toHaveLength(count - 1);
    cleanup();
  }
});

// regression: word-tiles-compact-rail-hides-person
test('a Word Tiles table on a phone names every seat live, as its full strip does', () => {
  const people: FramePeople = { name: (person) => `${person} (renamed)` };
  for (const count of [2, 3, 4]) {
    mount(count, 'white', { people });
    expect(screen.getByTestId('game-session-white-person').textContent).toBe(
      'white (renamed)'
    );
    expect(screen.getByTestId('game-session-black-person').textContent).toBe(
      'black (renamed)'
    );
    cleanup();
  }
});
