import type {
  GameSessionChoice,
  GameSessionInput,
} from '@libs/game-session-shared-ts/game-session-choice';
import type {
  GameSession,
  PlayMode,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  gameSessionPersonSide,
  gameSessionTerminal,
} from '@libs/game-session-shared-ts/game-session-state';
import { type Accessor, onCleanup } from 'solid-js';
import type { useGameSessionPrivateSetup } from './use-game-session-private-setup';

type ChoiceOptions = {
  myId: Accessor<string>;
  gameId: Accessor<string>;
  /** The game session the screen shows. */
  current: Accessor<GameSession | null>;
  /** The room's game session as it stands now, ahead of the next paint. */
  latest: Accessor<GameSession | null>;
  send: (choice: GameSessionChoice) => Promise<string | null>;
  privateSetup: Pick<
    ReturnType<typeof useGameSessionPrivateSetup>,
    'has' | 'draft' | 'complete'
  >;
};

type Send = (
  input: GameSessionInput,
  game: GameSession | null
) => Promise<string | null>;

/** The readiness the person can give now; `null` while their private setup is incomplete. */
function readiness(setup: ChoiceOptions['privateSetup']) {
  if (!setup.has()) return { operation: 'ready' } as const;
  return setup.complete()
    ? ({ operation: 'ready', setup: setup.draft() } as const)
    : null;
}

/**
 * One press to a game against bots: the game is created when there is none
 * to start, its creator becomes ready, and it starts. Every step is the
 * choice its own control sends, so the room's rules decide each of them, and
 * the start names the set-up the person saw.
 */
function useBotStart(
  options: ChoiceOptions,
  send: Send,
  create: (mode: PlayMode) => Promise<string | null>
) {
  let left = false;
  onCleanup(() => {
    left = true;
  });
  /** The set-up to start: the one shown, or a new one this press opens. */
  const setUp = async (): Promise<GameSession | null> => {
    const shown = options.current();
    if (shown !== null && !gameSessionTerminal(shown)) return shown;
    const id = await create('vs-bot');
    const opened = options.latest();
    // Another game took its place: the screen shows that one instead.
    return id !== null && opened?.id === id ? opened : null;
  };
  const run = async (): Promise<void> => {
    const game = await setUp();
    if (left || game?.status !== 'configuring') return;
    const side = gameSessionPersonSide(game, options.myId());
    if (side !== null && !game.ready.includes(side)) {
      const ready = readiness(options.privateSetup);
      if (ready === null) return;
      await send(ready, game);
      if (left) return;
    }
    await send({ operation: 'start' }, game);
  };
  // A second press while the first is still answered joins it.
  let starting: Promise<void> | null = null;
  return (): Promise<void> => {
    starting ??= run().finally(() => {
      starting = null;
    });
    return starting;
  };
}

/**
 * One press to a game with a person of the space: a table is opened when
 * there is none being set up, and the person is invited to its first open
 * seat. Both steps are the choices their own controls send, so the room's
 * rules decide each: a refused invitation leaves the table open, its seat
 * still to fill.
 */
function useFriendChallenge(
  options: ChoiceOptions,
  send: Send,
  create: (mode: PlayMode) => Promise<string | null>
) {
  let left = false;
  onCleanup(() => {
    left = true;
  });
  const run = async (person: string): Promise<void> => {
    const shown = options.current();
    if (shown !== null && !gameSessionTerminal(shown)) return;
    const id = await create('vs-human');
    const game = options.latest();
    // Another game took its place: the screen shows that one instead.
    if (left || id === null || game?.id !== id) return;
    if (game.status !== 'configuring') return;
    const side = game.sides.find((each) => game[each].kind === 'open');
    if (side === undefined) return;
    await send({ operation: 'invite', side, person }, game);
  };
  // A second press while the first is still answered joins it.
  let challenging: Promise<void> | null = null;
  return (person: string): Promise<void> => {
    challenging ??= run(person).finally(() => {
      challenging = null;
    });
    return challenging;
  };
}

export function useGameSessionChoices(options: ChoiceOptions) {
  const sendFor: Send = (input, game) =>
    options.send({
      ...input,
      ...(input.operation === 'create' ? { game: options.gameId() } : {}),
      gameId: game?.id ?? null,
      revision: game?.revision ?? 0,
    });
  const send = (input: GameSessionInput) => sendFor(input, options.current());
  // A start control can still receive a tap while a room update is painting.
  let creating = false;
  const create = async (mode: PlayMode) => {
    const current = options.current();
    if (creating || (current !== null && !gameSessionTerminal(current)))
      return null;
    creating = true;
    try {
      return await send({ operation: 'create', mode });
    } finally {
      creating = false;
    }
  };
  const choose = async (input: GameSessionInput): Promise<void> => {
    if (input.operation === 'create') await create(input.mode);
    else await send(input);
  };
  const ready = async (): Promise<void> => {
    const input = readiness(options.privateSetup);
    if (input !== null) await choose(input);
  };
  return {
    choose,
    ready,
    startBots: useBotStart(options, sendFor, create),
    challenge: useFriendChallenge(options, sendFor, create),
  };
}
