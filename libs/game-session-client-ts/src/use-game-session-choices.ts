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
  current: Accessor<GameSession | null>;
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

function readiness(setup: ChoiceOptions['privateSetup']) {
  if (!setup.has()) return { operation: 'ready' } as const;
  return setup.complete()
    ? ({ operation: 'ready', setup: setup.draft() } as const)
    : null;
}

function useBotStart(
  options: ChoiceOptions,
  send: Send,
  create: (mode: PlayMode) => Promise<string | null>
) {
  let left = false;
  onCleanup(() => {
    left = true;
  });
  const setUp = async (): Promise<GameSession | null> => {
    const shown = options.current();
    if (shown !== null && !gameSessionTerminal(shown))
      return shown.mode === 'vs-bot' ? shown : null;
    const id = await create('vs-bot');
    const opened = options.latest();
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
  let starting: Promise<void> | null = null;
  return (): Promise<void> => {
    starting ??= run().finally(() => {
      starting = null;
    });
    return starting;
  };
}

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
    if (left || id === null || game?.id !== id) return;
    if (game.status !== 'configuring') return;
    const side = game.sides.find((each) => game[each].kind === 'open');
    if (side === undefined) return;
    await send({ operation: 'invite', side, person }, game);
  };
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
  const resignCurrent = async (gameId: string): Promise<boolean> => {
    const game = options.latest();
    if (game?.id !== gameId || game.status !== 'active') return false;
    await sendFor({ operation: 'resign' }, game);
    return true;
  };
  const ready = async (): Promise<void> => {
    const input = readiness(options.privateSetup);
    if (input !== null) await choose(input);
  };
  return {
    choose,
    resignCurrent,
    ready,
    startBots: useBotStart(options, sendFor, create),
    challenge: useFriendChallenge(options, sendFor, create),
  };
}
