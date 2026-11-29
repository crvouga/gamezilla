import { afterEach, describe, expect, test } from 'bun:test';
import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import type { FrameStart } from '@libs/game-session-client-ts/game-frame-view-types';
import type { GameSessionPlace } from '@libs/game-session-client-ts/game-session-places';
import type { GameSessionScreenViewProps } from '@libs/game-session-client-ts/game-session-screen-view';
import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import {
  frameProps,
  hostSetup,
  mountFrame,
  setupProps,
  setupSeat,
} from './frame-fixture';

afterEach(cleanup);

/** The filled commands a person could press now. */
function filled(): (string | undefined)[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      'button[data-variant="solid"]:not([disabled])'
    )
  ).map((button) => button.dataset['testid']);
}

const shown = (id: string): boolean => screen.queryByTestId(id) !== null;

/** The creator has not said they are ready; nothing else holds the game back. */
const UNREADY: FrameStart = {
  reason: { kind: 'unready', count: 1 },
  hostStarts: false,
  readiness: { ready: false, blocked: false },
  canStart: true,
};

/** Play Bots before any game: nothing is set up in the space. */
function entryProps(
  over: Partial<GameSessionScreenViewProps> = {}
): GameSessionScreenViewProps {
  return frameProps({
    phase: 'none',
    place: { screen: 'home' },
    status: null,
    viewerSide: null,
    play: FRAME_NO_PLAY,
    record: null,
    ...over,
  });
}

/** A set-up of the creator and one bot, the creator not yet ready. */
function soloSetup(over: Partial<GameSessionScreenViewProps> = {}) {
  return setupProps(
    { screen: 'setup' },
    { setup: hostSetup({ start: UNREADY }), ...over }
  );
}

const mountBots = (props: () => GameSessionScreenViewProps) =>
  mountFrame(props, 390, 'vs-bot');

describe('Play Bots before any game', () => {
  // regression: bot-game-start-needs-six-taps
  test('opens on one filled Start game, which starts a game in one press', () => {
    let starts = 0;
    const chosen: GameSessionInput[] = [];
    mountBots(() =>
      entryProps({
        onStartBots: async () => {
          starts += 1;
        },
        onChoose: async (input) => {
          chosen.push(input);
        },
      })
    );
    expect(filled()).toEqual(['game-session-start']);
    expect(screen.getByTestId('game-session-start').textContent).toBe(
      'Start game'
    );
    // Nothing to get ready with first, and what is played is named.
    expect(shown('game-session-ready')).toBe(false);
    expect(screen.getByTestId('play-bots-mode').textContent).toContain(
      'Counting race'
    );
    // The bots say what the press does.
    expect(screen.getByTestId('play-bots-opponent').textContent).toContain(
      'Start the game and we play.'
    );
    fireEvent.click(screen.getByTestId('game-session-start'));
    expect(starts).toBe(1);
    expect(chosen).toEqual([]);
  });

  test('keeps the options one quiet press away, before anything starts', () => {
    const chosen: GameSessionInput[] = [];
    mountBots(() =>
      entryProps({
        onChoose: async (input) => {
          chosen.push(input);
        },
      })
    );
    const options = screen.getByTestId('game-session-create');
    expect(options.textContent).toBe('Change options');
    expect(options.dataset['variant']).not.toBe('solid');
    fireEvent.click(options);
    expect(chosen).toEqual([{ operation: 'create', mode: 'vs-bot' }]);
  });

  test('a game with a private setup to arrange opens its set-up first', () => {
    mountBots(() => entryProps({ quickStart: false }));
    expect(filled()).toEqual(['game-session-create']);
    expect(screen.getByTestId('game-session-create').textContent).toBe(
      'Set up bot game'
    );
    expect(shown('game-session-start')).toBe(false);
  });

  test('a start that was refused says why and can be pressed again', () => {
    mountBots(() => entryProps({ error: 'The room is closed.' }));
    expect(screen.getByTestId('game-session-error').textContent).toContain(
      'The room is closed.'
    );
    expect(filled()).toEqual(['game-session-start']);
  });

  test('someone who may not start a game is told who does', () => {
    mountBots(() => entryProps({ canCreate: false }));
    expect(shown('game-session-start')).toBe(false);
    expect(shown('game-session-create')).toBe(false);
    // No empty dock is left where the commands would be.
    expect(
      document.querySelector('[data-component="GameLobbyDock"]')
    ).toBeNull();
    expect(document.body.textContent).toContain(
      'Waiting for the host to start a game.'
    );
  });
});

describe('a bot set-up where the creator is the only person', () => {
  test('starts in one press, with no readiness to give first', () => {
    let starts = 0;
    const chosen: GameSessionInput[] = [];
    mountBots(() =>
      soloSetup({
        onStartBots: async () => {
          starts += 1;
        },
        onChoose: async (input) => {
          chosen.push(input);
        },
      })
    );
    expect(filled()).toEqual(['game-session-start']);
    expect(shown('game-session-ready')).toBe(false);
    expect(screen.getByTestId('game-session-startable').textContent).toBe(
      'Ready to start.'
    );
    fireEvent.click(screen.getByTestId('game-session-start'));
    expect(starts).toBe(1);
    expect(chosen).toEqual([]);
  });

  test("chooses the bot's strength on its card, with the clock one press away", () => {
    const opened: GameSessionPlace[] = [];
    const chosen: GameSessionInput[] = [];
    mountBots(() =>
      soloSetup({
        onOpen: (place) => opened.push(place),
        onChoose: async (input) => {
          chosen.push(input);
        },
        setup: hostSetup({
          start: UNREADY,
          options: {
            players: null,
            groups: [],
            position: 'fixture',
            editable: true,
            clock: { minutes: 5, increment: 3 },
          },
        }),
      })
    );
    // The lone bot is the opponent to face: it speaks, and names its side.
    const card = screen.getByTestId('play-bots-black-choices');
    expect(card.dataset['component']).toBe('GameOpponentCard');
    expect(card.textContent).toContain('I play a steady game.');
    expect(screen.getByTestId('play-bots-black-person').textContent).toBe(
      'Bot (medium)'
    );
    const medium = screen.getByTestId('play-bots-black-difficulty-medium');
    expect(medium instanceof HTMLInputElement && medium.checked).toBe(true);
    fireEvent.click(screen.getByTestId('play-bots-black-difficulty-hard'));
    fireEvent.click(screen.getByTestId('play-bots-options'));
    expect(chosen).toEqual([
      { operation: 'difficulty', side: 'black', difficulty: 'hard' },
    ]);
    expect(opened).toEqual([{ screen: 'clock' }]);
    expect(filled()).toEqual(['game-session-start']);
  });

  test("the player's own seat only reads, under the bot", () => {
    mountBots(() => soloSetup());
    expect(screen.getByTestId('play-bots-white').tagName).not.toBe('BUTTON');
    expect(shown('play-bots-white-difficulty-easy')).toBe(false);
  });

  test('once ready, Start only starts and readiness can still be taken back', () => {
    let starts = 0;
    mountBots(() =>
      setupProps(
        { screen: 'setup' },
        {
          onStartBots: async () => {
            starts += 1;
          },
        }
      )
    );
    expect(filled()).toEqual(['game-session-start']);
    expect(screen.getByTestId('game-session-ready').textContent).toBe(
      "I'm not ready"
    );
    fireEvent.click(screen.getByTestId('game-session-start'));
    expect(starts).toBe(1);
  });

  test('an incomplete private setup is still arranged first', () => {
    mountBots(() =>
      soloSetup({
        setup: hostSetup({
          privateSetup: { complete: false, locked: false },
          start: { ...UNREADY, readiness: { ready: false, blocked: true } },
        }),
      })
    );
    expect(filled()).toEqual(['game-session-setup-arrange']);
    expect(shown('game-session-start')).toBe(false);
  });

  test('a start that was refused says why and can be pressed again', () => {
    mountBots(() => soloSetup({ error: 'The room is closed.' }));
    expect(screen.getByTestId('game-session-error').textContent).toContain(
      'The room is closed.'
    );
    expect(filled()).toEqual(['game-session-start']);
  });
});

describe('a set-up that includes another person', () => {
  const withGuest = (start: FrameStart) =>
    hostSetup({
      start,
      seats: [
        setupSeat('white', { kind: 'person', person: 'avery-id' }, 'avery', {
          host: true,
          own: true,
        }),
        setupSeat('black', { kind: 'person', person: 'jordan-id' }, 'jordan', {
          ready: true,
        }),
      ],
    });

  test('keeps getting ready and starting as two steps, at a bot table too', () => {
    let starts = 0;
    mountBots(() =>
      soloSetup({
        setup: withGuest(UNREADY),
        onStartBots: async () => {
          starts += 1;
        },
      })
    );
    expect(filled()).toEqual(['game-session-ready']);
    expect(shown('game-session-start')).toBe(false);
    expect(starts).toBe(0);
  });

  test('Play a Friend keeps its two steps when a bot holds the other seat', () => {
    mountFrame(() => soloSetup());
    expect(filled()).toEqual(['game-session-ready']);
    expect(shown('game-session-start')).toBe(false);
    expect(screen.getByTestId('game-session-startable').textContent).toBe(
      'Everyone else is in. Get ready to start.'
    );
  });
});
