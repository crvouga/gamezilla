import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { t } from '@lingui/core/macro';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import { standingWords } from '@pkgs/turn-game-shared-ts/coach-conversation';
import type {
  CoachMood,
  CoachSuggestion,
  GameCoach,
  MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { useCoachCue } from '@pkgs/ui-root-client-ts/coach-voice';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import { type CoachSaid, CoachTalk } from './coach-talk';
import type { FrameCoach } from './game-frame-view-types';
import { useCoachMemory } from './use-coach-memory';
import { readAfter, readInTurns } from './use-coach-reading';
import type { GameSessionFrameModel } from './use-game-session-screen';

const SETTLE_MS = 400;

type Hint = {
  readonly at: string;
  readonly suggestion: CoachSuggestion;
  readonly step: number;
};

type Coached = { readonly game: GameSession; readonly side: GameSide };

type Guided = Coached & { readonly guide: GameCoach };

function lastOwnPly({ game, side }: Coached): number {
  const first = game.sides.indexOf(side) + 1;
  const played = game.moves.length;
  return played < first ? 0 : played - ((played - first) % game.sides.length);
}

function ownTurns(coached: Coached): number {
  return Math.ceil(lastOwnPly(coached) / coached.game.sides.length);
}

function positionKey({ game }: Coached): string {
  return `${game.id}:${game.moves.length}`;
}

function myTurn({ game, side }: Coached): boolean {
  return game.turn === side;
}

function fullyShown(hint: Hint | null): boolean {
  return hint !== null && hint.step >= hint.suggestion.steps.length - 1;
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

function samePosition(a: Guided | null, b: Guided | null): boolean {
  return (
    a?.game.id === b?.game.id &&
    a?.game.moves.length === b?.game.moves.length &&
    a?.guide === b?.guide
  );
}

function tookHint(found: Coached, hint: Hint | null): boolean {
  return (
    hint !== null &&
    !fullyShown(hint) &&
    found.game.moves[lastOwnPly(found) - 1]?.uci === hint.suggestion.action
  );
}

const opportunities = new Map<
  string,
  'mateThreat' | 'threat' | 'mateChance' | 'loose'
>([
  ['threat mate', 'mateThreat'],
  ['threat', 'threat'],
  ['gift mate', 'mateChance'],
  ['gift piece', 'loose'],
] as const);

const achievements = new Map<
  string,
  'fork' | 'pin' | 'promotion' | 'doubleCheck' | 'recovery' | 'foundHint'
>([
  ['forks', 'fork'],
  ['pins', 'pin'],
  ['promotes', 'promotion'],
  ['double check', 'doubleCheck'],
  ['recovered', 'recovery'],
  ['found hint', 'foundHint'],
] as const);

function moveCue(found: Guided, heard: CoachSaid) {
  const move = heard.verdict;
  if (myTurn(found)) {
    const cue = opportunities.get(heard.topic);
    if (cue && (!move || move.ply === found.game.moves.length)) return cue;
  }
  if (move && move.side !== found.side) return null;
  const achievement = achievements.get(heard.topic);
  if (achievement) return achievement;
  return move?.grade === 'great' || move?.grade === 'brilliant'
    ? 'strong'
    : null;
}

function reviewMove(
  timers: ReturnType<typeof useTimers>,
  rules: ReturnType<typeof useTurnGames>,
  found: Guided,
  done: (verdicts: MoveVerdict[]) => void
) {
  const { game, side, guide } = found;
  return readAfter(timers, SETTLE_MS, () => {
    const turns = rules.turnsForPosition(game.fen);
    const played = game.moves.map((move) => move.uci);
    const verdicts: MoveVerdict[] = [];
    return readInTurns(
      timers,
      guide.review({
        moves: turns?.moves(game.fen, '', played) ?? [],
        viewer: side,
        from: Math.max(0, played.length - game.sides.length),
        quick: true,
      }),
      (verdict) => verdicts.push(verdict),
      () => done(verdicts)
    );
  });
}

function useCoachTalk(
  guided: Accessor<Guided | null>,
  hint: Accessor<Hint | null>,
  store: ConstructorParameters<typeof CoachTalk>[0]
): Accessor<CoachSaid | null> {
  const timers = useTimers();
  const rules = useTurnGames();
  const [said, setSaid] = createSignal<CoachSaid | null>(null);
  const talk = new CoachTalk(store);
  const say = useCoachCue(() => {
    const position = guided();
    return position ? positionKey(position) : '';
  });
  let talkingOf = '';
  const meet = (found: Guided): void => {
    if (talkingOf === found.game.id) return;
    talkingOf = found.game.id;
    const greeting =
      lastOwnPly(found) === 0 ? found.guide.greet(store.read().habits) : null;
    setSaid(talk.begin(found.game.id, greeting));
  };
  const judge = (
    found: Guided,
    verdicts: readonly MoveVerdict[],
    moved: boolean
  ): void => {
    const heard = talk.judged({
      side: found.side,
      turn: ownTurns(found),
      verdicts,
      dangers: myTurn(found) ? found.guide.watch(found.game.fen) : [],
      foundHint: tookHint(found, untrack(hint)),
    });
    if (heard === 'nothing new') return;
    setSaid(heard === 'nothing to say' ? null : heard);
    if (!moved || heard === 'nothing to say') return;
    const cue = moveCue(found, heard);
    if (cue) say(cue);
  };
  createEffect(guided, (found, before) => {
    if (found === null) return undefined;
    const moved =
      before?.game.id === found.game.id &&
      found.game.moves.length > before.game.moves.length;
    meet(found);
    if (found.game.moves.length === 0) return undefined;
    return reviewMove(timers, rules, found, (verdicts) =>
      judge(found, verdicts, moved)
    );
  });
  return said;
}

type Line = FrameCoach['line'];

const HINT_MOODS: readonly CoachMood[] = ['thinking', 'curious', 'pleased'];

function hintLine(hint: Hint): Line {
  return {
    message: hint.suggestion.steps[hint.step] ?? '',
    contextKey: `${hint.at}:hint:${hint.step}`,
    mood: fullyShown(hint) ? 'pleased' : (HINT_MOODS[hint.step] ?? 'curious'),
  };
}

function saidLine(found: Coached, said: CoachSaid): Line {
  const { message, mood, topic, verdict } = said;
  return {
    message,
    mood,
    contextKey: `${found.game.id}:${verdict?.ply ?? ownTurns(found)}:${topic}`,
    move: verdict,
  };
}

function outlookLine({ game, side, guide }: Guided): Line {
  const outlook = guide.outlook(game.fen, side);
  return {
    ...standingWords(outlook, game.id, ownTurns({ game, side })),
    contextKey: `${game.id}:${outlook.topic}`,
    hushed: true,
  };
}

function companion({ game, side }: Coached): FrameCoach {
  const mine = myTurn({ game, side });
  return {
    line: {
      message: mine ? t`Your move.` : t`Thinking about its move…`,
      mood: mine ? 'calm' : 'thinking',
      contextKey: `${game.id}:${game.moves.length}`,
      hushed: true,
    },
    canHint: false,
    onHint: () => undefined,
    hintable: false,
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

function useCoachless(coached: Accessor<Coached | null>): Accessor<boolean> {
  const presentation = useGamePresentation();
  return createMemo(() => {
    const found = coached();
    return found !== null && presentation(found.game.fen).coach === undefined;
  });
}

function useHinting(guided: Accessor<Guided | null>) {
  const [asked, setAsked] = createSignal<Hint | null>(null);
  const hint = createMemo(() => {
    const found = guided();
    const given = asked();
    return found !== null && given?.at === positionKey(found) ? given : null;
  });
  const ask = (): void => {
    const found = guided();
    const given = hint();
    if (found === null || fullyShown(given)) return;
    if (given !== null) {
      setAsked({ ...given, step: given.step + 1 });
      return;
    }
    const suggestion = found.guide.suggest(found.game.fen);
    if (suggestion !== null)
      setAsked({ at: positionKey(found), suggestion, step: 0 });
  };
  return { asked, hint, ask };
}

export function useLiveCoach(model: CoachedModel) {
  const coached = createMemo(() => coachedGame(model));
  const coachless = useCoachless(coached);
  const coach = useLoadedCoach(coached);
  const memory = useCoachMemory();
  const guided = createMemo(
    (): Guided | null => {
      const found = coached();
      const guide = coach();
      return found === null || guide === null || !memory.ready()
        ? null
        : { ...found, guide };
    },
    { equals: samePosition }
  );
  const { asked, hint, ask } = useHinting(guided);
  const said = useCoachTalk(guided, asked, memory);
  const line = (found: Guided): Line => {
    const given = hint();
    if (given !== null) return hintLine(given);
    const words = said();
    return words === null ? outlookLine(found) : saidLine(found, words);
  };
  return {
    coach: createMemo((): FrameCoach | null => {
      const found = guided();
      if (found !== null)
        return {
          line: line(found),
          canHint: myTurn(found) && !fullyShown(hint()),
          onHint: ask,
        };
      const bare = coached();
      return bare !== null && coachless() ? companion(bare) : null;
    }),
    pointed: (): string | null => {
      const given = hint();
      return given !== null && fullyShown(given)
        ? given.suggestion.action
        : null;
    },
  };
}
