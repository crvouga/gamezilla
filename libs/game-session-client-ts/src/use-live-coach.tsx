import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { t } from '@lingui/core/macro';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import {
  type CoachSuggestion,
  type GameCoach,
  isRegretted,
  type MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { useCoachPresent } from '@pkgs/ui-root-client-ts/speaking-avatar';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import type { FrameCoach } from './game-frame-view-types';
import { readAfter, readInTurns } from './use-coach-reading';
import type { GameSessionFrameModel } from './use-game-session-screen';

const SETTLE_MS = 400;

type Hint = {
  readonly at: string;
  readonly suggestion: CoachSuggestion;
  readonly shown: boolean;
};

type Coached = { readonly game: GameSession; readonly side: GameSide };

function lastOwnPly({ game, side }: Coached): number {
  const first = game.sides.indexOf(side) + 1;
  const played = game.moves.length;
  return played < first ? 0 : played - ((played - first) % game.sides.length);
}

function positionKey({ game }: Coached): string {
  return `${game.id}:${game.moves.length}`;
}

function myTurn({ game, side }: Coached): boolean {
  return game.turn === side;
}

function useLoadedCoach(
  coached: Accessor<Coached | null>
): Accessor<GameCoach | null> {
  const presentation = useGamePresentation();
  const [coach, setCoach] = createSignal<GameCoach | null>(null);
  const taught = createMemo(
    () => {
      const found = coached();
      return found === null ? null : presentation(found.game.fen);
    },
    { equals: (a, b) => a?.id === b?.id }
  );
  createEffect(taught, (game) => {
    let left = false;
    setCoach(null);
    game?.coach?.().then(
      (loaded) => {
        if (!left) setCoach(loaded);
      },
      () => undefined
    );
    return () => {
      left = true;
    };
  });
  return coach;
}

function useLastVerdict(
  coached: Accessor<Coached | null>,
  coach: Accessor<GameCoach | null>
): Accessor<MoveVerdict | null> {
  const timers = useTimers();
  const rules = useTurnGames();
  const [verdict, setVerdict] = createSignal<MoveVerdict | null>(null);
  const subject = createMemo(
    () => {
      const found = coached();
      const guide = coach();
      return found === null || guide === null
        ? null
        : { ...found, guide, ply: lastOwnPly(found) };
    },
    {
      equals: (a, b) =>
        a?.game.id === b?.game.id && a?.ply === b?.ply && a?.guide === b?.guide,
    }
  );
  createEffect(subject, (found) => {
    setVerdict(null);
    if (found === null || found.ply === 0) return undefined;
    return readAfter(timers, SETTLE_MS, () => {
      const turns = rules.turnsForPosition(found.game.fen);
      const played = found.game.moves.map((move) => move.uci);
      const moves = turns?.moves(found.game.fen, '', played) ?? [];
      const reviewer = found.guide.review({
        moves: moves.slice(0, found.ply),
        viewer: found.side,
        from: Math.max(0, found.ply - 2),
        quick: true,
      });
      return readInTurns(timers, reviewer, (read) => {
        if (read.ply === found.ply) setVerdict(read);
      });
    });
  });
  return verdict;
}

type Line = FrameCoach['line'];

function hintLine(hint: Hint): Line {
  return {
    message: hint.shown ? hint.suggestion.reason : hint.suggestion.nudge,
    contextKey: `${hint.at}:${hint.shown ? 'move' : 'nudge'}`,
    mood: 'calm',
  };
}

function verdictLine(found: Coached, verdict: MoveVerdict): Line {
  return {
    message: verdict.comment,
    contextKey: `${found.game.id}:${verdict.ply}`,
    move: verdict,
  };
}

function coachLine(
  found: Coached,
  said: {
    readonly hint: Hint | null;
    readonly verdict: MoveVerdict | null;
    readonly warning: string | null;
  }
): Line {
  if (said.hint !== null) return hintLine(said.hint);
  if (lastOwnPly(found) === 0)
    return {
      message: t`Good luck! Ask me for a hint any time.`,
      contextKey: `${found.game.id}:start`,
    };
  if (said.verdict === null)
    return {
      message: '',
      contextKey: `${found.game.id}:thinking`,
      thinking: true,
    };
  if (said.warning === null || isRegretted(said.verdict.grade))
    return verdictLine(found, said.verdict);
  return {
    message: said.warning,
    contextKey: `${positionKey(found)}:warning`,
    mood: 'concerned',
  };
}

type CoachedModel = Pick<GameSessionFrameModel, 'current' | 'mySide'>;

function coachedGame(model: CoachedModel): Coached | null {
  const game = model.current();
  const side = model.mySide();
  if (game === null || side === null) return null;
  return game.mode === 'vs-bot' && game.status === 'active'
    ? { game, side }
    : null;
}

export function useLiveCoach(model: CoachedModel) {
  const [present, setPresent] = useCoachPresent();
  const coached = createMemo(() => coachedGame(model));
  const coach = useLoadedCoach(coached);
  const verdict = useLastVerdict(() => (present() ? coached() : null), coach);
  const [asked, setAsked] = createSignal<Hint | null>(null);
  const hint = createMemo(() => {
    const found = coached();
    const given = asked();
    return found !== null && given?.at === positionKey(found) ? given : null;
  });
  const warning = createMemo(() => {
    const found = coached();
    return found !== null && present() && myTurn(found)
      ? (coach()?.warn(found.game.fen) ?? null)
      : null;
  });
  const ask = (): void => {
    const found = coached();
    const given = hint();
    if (found === null) return;
    if (given !== null) {
      setAsked({ ...given, shown: true });
      return;
    }
    const suggestion = coach()?.suggest(found.game.fen) ?? null;
    if (suggestion !== null)
      setAsked({ at: positionKey(found), suggestion, shown: false });
  };
  return {
    coach: createMemo((): FrameCoach | null => {
      const found = coached();
      if (found === null || coach() === null) return null;
      return {
        on: present(),
        line: coachLine(found, {
          hint: hint(),
          verdict: verdict(),
          warning: warning(),
        }),
        canHint: myTurn(found) && hint()?.shown !== true,
        onHint: () => {
          setPresent(true);
          ask();
        },
        onToggle: () => setPresent((now) => !now),
      };
    }),
    pointed: (): string | null => {
      const given = hint();
      return given?.shown === true ? given.suggestion.action : null;
    },
  };
}
