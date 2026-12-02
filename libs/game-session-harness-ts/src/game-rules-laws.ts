import { DEFAULT_BOT_DIFFICULTY } from '@libs/game-session-shared-ts/game-session-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type AssertPropertyParams,
  assertProperty,
} from '@pkgs/property-shared-ts/assert-property';
import type {
  BotDifficulty,
  GameBots,
  GameRules,
  GameSide,
  GameWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSides, plainWinner } from '@pkgs/turn-game-shared-ts/game-rules';
import fc from 'fast-check';
import type { HarnessGame, TurnHarnessGame } from './harness-game';
import { isTurnHarnessGame } from './harness-game';
import {
  committedProposal,
  playedRules,
  playedRulesOf,
  scriptedRandom,
  splitDealtPosition,
} from './played-rules';

export type GameLaw = { readonly name: string; readonly check: () => void };

const WALK_PLIES = 40;
const BOT_PLIES = 30;

type Step = {
  readonly position: string;
  readonly turn: GameSide;
  readonly label: string;
  readonly winner: GameWinner | null;
  readonly reason: string | null;
};

type PlayedMove = NonNullable<ReturnType<GameRules['play']>>;

export function law(
  game: Pick<HarnessGame, 'label'>,
  name: string,
  check: () => void
): GameLaw {
  return {
    name,
    check: () => {
      try {
        check();
      } catch (cause) {
        throw new Error(`${game.label} breaks "${name}"`, { cause });
      }
    },
  };
}

export function must(holds: boolean, problem: string): void {
  if (!holds) throw new Error(problem);
}

function mustBe<Value>(value: Value | null, problem: string): Value {
  if (value === null) throw new Error(problem);
  return value;
}

function committingAt(game: TurnHarnessGame, position: string): boolean {
  const commit = game.shared.turnGame.rules.hands?.commit;
  return (
    commit !== undefined &&
    commit.sides(splitDealtPosition(position).position).length > 0
  );
}

function offered(
  game: TurnHarnessGame,
  played: { readonly rules: GameRules; readonly position: string },
  action: string,
  accepted: () => boolean
): boolean {
  const hands = game.shared.turnGame.rules.hands;
  if (hands === undefined)
    return played.rules.legal(played.position).includes(action);
  const at = splitDealtPosition(played.position);
  const commit = hands.commit;
  const side = commit?.sides(at.position)[0];
  if (commit === undefined || side === undefined) return accepted();
  return (
    'commitment' in
    commit.accept(at.position, side, hands.hand(at.hidden, side), action)
  );
}

function seat(
  game: TurnHarnessGame,
  position: string
): { readonly position: string; readonly hand: string | null } {
  const hands = game.shared.turnGame.rules.hands;
  if (hands === undefined) return { position, hand: null };
  const at = splitDealtPosition(position);
  const side = hands.commit?.sides(at.position)[0] ?? at.turn;
  return { position: at.position, hand: hands.hand(at.hidden, side) };
}

function allCommitted(commitments: readonly (string | null)[]): string | null {
  const settled: string[] = [];
  for (const commitment of commitments) {
    if (commitment === null) return null;
    settled.push(commitment);
  }
  return committedProposal(settled);
}

function seatsProposal(
  game: TurnHarnessGame,
  position: string,
  choose: (position: string, hand: string | null) => string | null
): string | null {
  const hands = game.shared.turnGame.rules.hands;
  if (hands === undefined) return choose(position, null);
  const at = splitDealtPosition(position);
  const committing = hands.commit?.sides(at.position) ?? [];
  if (committing.length === 0)
    return choose(at.position, hands.hand(at.hidden, at.turn));
  return allCommitted(
    committing.map((side) => choose(at.position, hands.hand(at.hidden, side)))
  );
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function walk(rules: GameRules, picks: readonly number[]) {
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  const steps: Step[] = [];
  for (const pick of picks) {
    const legal = rules.legal(position);
    if (legal.length === 0) break;
    const action = present(legal[pick % legal.length], 'a legal action');
    const played = mustBe(
      rules.play(position, action, history, actions),
      `the legal action ${action} was refused at ${position}`
    );
    actions.push(action);
    position = played.position;
    history = played.history;
    steps.push({
      position,
      turn: played.turn,
      label: played.label,
      winner: played.winner,
      reason: played.reason,
    });
    if (played.winner !== null) break;
  }
  return { actions, steps, position, history };
}

export const picks = fc.array(fc.nat(), { maxLength: WALK_PLIES });
const draw = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
const strangers = fc.oneof(
  fc.string({ maxLength: 6 }),
  fc.stringMatching(/^[a-h][1-8][a-h][1-8][a-z]?$/),
  fc.stringMatching(/^-?[0-9]{1,2}$/)
);

export function knownGamePositions(game: HarnessGame): readonly string[] {
  const positions = [game.shared.registration.rules.initial()];
  if (isTurnHarnessGame(game)) {
    const rules = playedRulesOf(game);
    const line = game.fixtures.firstSideVictory;
    positions.push(
      ...Array.from({ length: line.length + 1 }, (_, ply) =>
        rules.replay(line, ply)
      )
    );
  }
  for (const example of game.simulationFixtures?.examples ?? [])
    positions.push(example.initialPosition, example.expectedPosition);
  return positions;
}

function misspellings(legal: readonly string[]): readonly string[] {
  return legal
    .slice(0, 6)
    .flatMap((action) => [
      ...['a', 'q', '!', '0', ' '].map((suffix) => `${action}${suffix}`),
      action.slice(0, -1),
      ` ${action}`,
      action.toUpperCase(),
    ])
    .filter((candidate) => !legal.includes(candidate));
}

function knownVictory(game: TurnHarnessGame): void {
  const rules = playedRulesOf(game);
  const victory = game.fixtures.firstSideVictory;
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  for (const [index, action] of victory.entries()) {
    const played = mustBe(
      rules.play(position, action, history, actions),
      `the known move ${action} was refused`
    );
    const last = index === victory.length - 1;
    must(
      played.winner === (last ? 'white' : null),
      last ? 'the known victory did not win' : `${action} ended the game early`
    );
    actions.push(action);
    position = played.position;
    history = played.history;
  }
  for (const action of [
    ...rules.legal(position),
    ...victory,
    ...game.fixtures.refusedOpenings,
  ])
    must(
      rules.play(position, action, history, actions) === null,
      `a won game accepted ${action}`
    );
  must(
    rules.replay(actions, actions.length) === position,
    'replaying the known victory reached another position'
  );
}

function sideAfter(sides: readonly GameSide[], mover: GameSide): GameSide {
  return present(
    sides[(sides.indexOf(mover) + 1) % sides.length],
    'the side after the mover'
  );
}

function takesTurns(game: TurnHarnessGame): void {
  const rules = playedRulesOf(game);
  assertProperty(
    `${game.label}: sides take turns`,
    fc.property(picks, (drawn) => {
      const played = walk(rules, drawn);
      let mover: GameSide = 'white';
      for (const [ply, step] of played.steps.entries()) {
        if (step.winner !== null) return;
        const other = sideAfter(gameSides(rules), mover);
        must(
          step.turn === other,
          `after ${mover}'s ${String(played.actions[ply])} at ply ${String(ply + 1)} it is ${String(step.turn)}'s turn, not ${other}'s`
        );
        mover = other;
      }
    })
  );
}

function duelRulesLaws(game: TurnHarnessGame): readonly GameLaw[] {
  const offered = game.shared.turnGame.capabilities;
  if (offered['vs-human'] === undefined && offered.matchmaking === undefined)
    return [];
  const rotating = game.shared.turnGame.rules.turnOrder !== 'rules';
  return [
    ...(rotating
      ? [
          law(
            game,
            'the first side moves first and every action passes the turn to the next declared side',
            () => takesTurns(game)
          ),
        ]
      : []),
    law(game, 'a side cannot win only where the game names a line to it', () =>
      cannotWinOnlyWhereKnown(game)
    ),
    law(game, 'every turn and every result names the seats of the game', () =>
      namesItsSeats(game)
    ),
  ];
}

function resultOfSeats(winner: GameWinner, sides: readonly GameSide[]) {
  if (typeof winner === 'string')
    return winner === 'draw' || sides.includes(winner);
  return (
    winner.length > 0 &&
    new Set(winner).size === winner.length &&
    winner.every((side) => sides.includes(side))
  );
}

function namesItsSeats(game: TurnHarnessGame): void {
  const rules = playedRulesOf(game);
  const sides = gameSides(rules);
  const matched = game.shared.turnGame.capabilities.matchmaking !== undefined;
  assertProperty(
    `${game.label}: turns and results name its seats`,
    fc.property(picks, (drawn) => {
      for (const step of walk(rules, drawn).steps) {
        must(
          sides.includes(step.turn),
          `the turn at ${step.position} goes to ${step.turn}, not a seat of the game`
        );
        if (step.winner === null) continue;
        must(
          resultOfSeats(step.winner, sides),
          `the result at ${step.position} names ${JSON.stringify(step.winner)}, not seats of the game`
        );
        must(
          !matched || typeof plainWinner(step.winner, sides) === 'string',
          `the matched result at ${step.position} has several winners`
        );
      }
    })
  );
}

function cannotWinOnlyWhereKnown(game: TurnHarnessGame): void {
  const rules = playedRulesOf(game);
  const both = (position: string) =>
    gameSides(rules).every((side) => rules.canWin(position, side));
  must(both(rules.initial()), 'a side cannot win from the starting position');
  const line = game.fixtures.secondSideCannotWin;
  if (line !== undefined) {
    const end = rules.replay(line, line.length);
    must(
      !rules.canWin(end, 'black') && rules.canWin(end, 'white'),
      'the known line leaves the second side able to win, or the first not'
    );
    return;
  }
  assertProperty(
    `${game.label}: every side can win`,
    fc.property(picks, (drawn) => {
      for (const step of walk(rules, drawn).steps)
        must(
          step.winner !== null || both(step.position),
          `a side cannot win at ${step.position}, which the game names no line to`
        );
    })
  );
}

function drawnOnlyWhereKnown(game: TurnHarnessGame): void {
  const rules = playedRulesOf(game);
  const sides = gameSides(rules);
  const isDraw = (winner: GameWinner | null) =>
    winner !== null &&
    resultOfSeats(winner, sides) &&
    plainWinner(winner, sides) === 'draw';
  const line = game.fixtures.drawByRules;
  if (line !== undefined) {
    must(
      isDraw(walkLine(rules, line)),
      'the known line its rules draw does not draw'
    );
    return;
  }
  assertProperty(
    `${game.label}: never drawn by its rules`,
    fc.property(picks, (drawn) => {
      for (const step of walk(rules, drawn).steps)
        must(
          !isDraw(step.winner),
          `its rules drew at ${step.position}, which the game names no line to`
        );
    })
  );
}

function walkLine(
  rules: GameRules,
  line: readonly string[]
): GameWinner | null {
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  let winner: GameWinner | null = null;
  for (const action of line) {
    const played = rules.play(position, action, history, actions);
    if (played === null) return null;
    actions.push(action);
    position = played.position;
    history = played.history;
    winner = played.winner;
  }
  return winner;
}

function cycling(draws: readonly number[]): () => number {
  let next = 0;
  return () => present(draws[next++ % draws.length], 'a drawn number');
}
const draws = fc.array(draw, { minLength: 1, maxLength: 12 });

function drawnSetups(
  setup: NonNullable<GameRules['setup']>,
  white: readonly number[],
  black: readonly number[]
) {
  return {
    white: setup.random(cycling(white)),
    black: setup.random(cycling(black)),
  };
}

function privateSetupLaws(game: TurnHarnessGame): readonly GameLaw[] {
  const rules = game.shared.turnGame.rules;
  const setup = rules.setup;
  if (setup === undefined) return [];
  return [
    law(game, 'every random setup is one complete setup', () =>
      assertProperty(
        `${game.label}: random setups`,
        fc.property(draws, (drawn) => {
          const chosen = setup.random(cycling(drawn));
          must(
            setup.accept(chosen) === chosen,
            `${chosen} is not one complete setup`
          );
        })
      )
    ),
    law(
      game,
      'whatever the setups, every proposal offered resolves to a public action, and nothing else resolves',
      () =>
        assertProperty(
          `${game.label}: resolution`,
          fc.property(
            draws,
            draws,
            picks,
            fc.array(strangers, { maxLength: 6 }),
            (white, black, drawn, sent) => {
              const setups = drawnSetups(setup, white, black);
              const played = walk(playedRules(rules, setups), drawn);
              const legal = rules.legal(played.position);
              for (const proposal of [...sent, ...misspellings(legal)])
                must(
                  legal.includes(proposal) ||
                    setup.resolve(played.position, proposal, setups) === null,
                  `${proposal}, which is not offered, resolved at ${played.position}`
                );
            }
          )
        )
    ),
    law(game, 'no position or label it shows spells out a setup', () =>
      assertProperty(
        `${game.label}: public positions`,
        fc.property(draws, draws, picks, (white, black, drawn) => {
          const setups = drawnSetups(setup, white, black);
          for (const step of walk(playedRules(rules, setups), drawn).steps)
            for (const hidden of [setups.white, setups.black])
              must(
                !step.position.includes(hidden) && !step.label.includes(hidden),
                `${step.position} shows a setup`
              );
        })
      )
    ),
  ];
}

function dealtHandsLaws(game: TurnHarnessGame): readonly GameLaw[] {
  const rules = game.shared.turnGame.rules;
  const hands = rules.hands;
  if (hands === undefined) return [];
  return [
    law(game, 'every deal shows each side a hand of its own', () =>
      assertProperty(
        `${game.label}: deals`,
        fc.property(draws, (drawn) => {
          const hidden = hands.deal(rules.initial(), scriptedRandom(drawn));
          must(
            hands.deal(rules.initial(), scriptedRandom(drawn)) === hidden,
            'the same draws dealt differently'
          );
          for (const side of gameSides(rules)) hands.hand(hidden, side);
        })
      )
    ),
    law(
      game,
      'every proposal a hand is offered resolves to a public action',
      () => {
        const played = playedRulesOf(game);
        assertProperty(
          `${game.label}: offered proposals`,
          fc.property(picks, (drawn) => {
            const walked = walk(played, drawn);
            for (const proposal of played.legal(walked.position))
              must(
                played.play(
                  walked.position,
                  proposal,
                  walked.history,
                  walked.actions
                ) !== null,
                `the offered ${proposal} was refused at ${walked.position}`
              );
          })
        );
      }
    ),
  ];
}

function refusedOpeningsLaw(game: TurnHarnessGame, rules: GameRules): GameLaw {
  return law(game, 'the known refused openings are refused', () => {
    for (const action of game.fixtures.refusedOpenings) {
      must(
        rules.play(rules.initial(), action, '', []) === null,
        `the opening ${action} was accepted`
      );
      must(
        !rules.legal(rules.initial()).includes(action),
        `the opening ${action} is offered as legal`
      );
    }
  });
}

function victoryLaws(game: TurnHarnessGame, rules: GameRules): GameLaw[] {
  return [
    law(
      game,
      'the known victory finishes the game for the first side and nothing follows it',
      () => knownVictory(game)
    ),
    refusedOpeningsLaw(game, rules),
  ];
}

function recognitionLaw(
  game: TurnHarnessGame,
  rules: GameRules,
  others: readonly HarnessGame[]
): GameLaw {
  return law(
    game,
    'every position a game reaches is recognized as this game alone',
    () => {
      for (const other of others)
        for (const position of knownGamePositions(other))
          must(
            !rules.recognizes(position),
            `it claims ${other.label}'s ${position}`
          );
      assertProperty(
        `${game.label}: positions name one game`,
        fc.property(picks, (drawn) => {
          for (const position of [
            rules.initial(),
            ...walk(rules, drawn).steps.map((step) => step.position),
          ]) {
            must(rules.recognizes(position), `${position} is not recognized`);
            for (const other of others)
              must(
                !other.shared.registration.rules.recognizes(position),
                `${other.label} claims ${position}`
              );
          }
        })
      );
    }
  );
}

function replayLaws(game: TurnHarnessGame, rules: GameRules): GameLaw[] {
  return [
    law(
      game,
      'replaying the accepted actions reproduces every position, deterministically',
      () =>
        assertProperty(
          `${game.label}: replay`,
          fc.property(picks, (drawn) => {
            const first = walk(rules, drawn);
            must(
              same(walk(rules, drawn), first),
              'the same actions played differently'
            );
            must(
              rules.replay(first.actions, 0) === rules.initial(),
              'replaying nothing is not the start'
            );
            for (const [ply, step] of first.steps.entries())
              must(
                rules.replay(first.actions, ply + 1) === step.position,
                `replay to ply ${ply + 1} reached another position`
              );
          })
        )
    ),
    law(
      game,
      'the moves shown are the accepted actions, labelled as they were played',
      () =>
        assertProperty(
          `${game.label}: moves`,
          fc.property(picks, (drawn) => {
            const played = walk(rules, drawn);
            const moves = rules.moves(
              played.position,
              played.history,
              played.actions
            );
            must(
              same(
                moves.map((move) => [move.label, move.after]),
                played.steps.map((step) => [step.label, step.position])
              ),
              'the moves shown differ from the moves played'
            );
          })
        )
    ),
  ];
}

function authorityLaw(game: TurnHarnessGame, rules: GameRules): GameLaw {
  return law(
    game,
    'only a legal action is accepted, and a finished game accepts none',
    () =>
      assertProperty(
        `${game.label}: authority`,
        fc.property(
          picks,
          fc.array(strangers, { maxLength: 8 }),
          (drawn, sent) => {
            const played = walk(rules, drawn);
            const legal = rules.legal(played.position);
            const finished = played.steps.at(-1)?.winner != null;
            const near =
              game.shared.turnGame.rules.hands === undefined
                ? misspellings(legal)
                : [];
            for (const action of [...sent, ...near, ...(finished ? legal : [])])
              must(
                (rules.play(
                  played.position,
                  action,
                  played.history,
                  played.actions
                ) !==
                  null) ===
                  (!finished && legal.includes(action)),
                `${action} was ${finished ? 'accepted after the game finished' : 'accepted against its legality'} at ${played.position}`
              );
          }
        )
      )
  );
}

function automationLaw(game: TurnHarnessGame, rules: GameRules): GameLaw {
  return law(
    game,
    'the automated participant only ever chooses a legal action',
    () =>
      assertProperty(
        `${game.label}: automation`,
        fc.property(picks, draw, (drawn, r) => {
          const { position, steps } = walk(rules, drawn);
          if (steps.at(-1)?.winner != null) return;
          const legal = rules.legal(position);
          const own = seat(game, position);
          const chosen = game.shared.automation.turns.choose(
            own.position,
            () => r,
            own.hand
          );
          must(
            legal.length === 0
              ? chosen === null
              : chosen !== null &&
                  offered(
                    game,
                    { rules, position },
                    chosen,
                    () =>
                      rules.play(
                        position,
                        chosen,
                        '',
                        walk(rules, drawn).actions
                      ) !== null
                  ),
            `the automated participant chose ${String(chosen)} at ${position}`
          );
        })
      )
  );
}

export function gameRulesLaws(
  game: TurnHarnessGame,
  others: readonly HarnessGame[]
): readonly GameLaw[] {
  const rules = playedRulesOf(game);
  return [
    ...victoryLaws(game, rules),
    recognitionLaw(game, rules, others),
    ...replayLaws(game, rules),
    authorityLaw(game, rules),
    ...duelRulesLaws(game),
    ...privateSetupLaws(game),
    ...dealtHandsLaws(game),
    law(game, 'its rules draw it only where the game names a line to it', () =>
      drawnOnlyWhereKnown(game)
    ),
    automationLaw(game, rules),
  ];
}

type BotChoose = GameBots['choose'];

type BotSeating = {
  readonly game: TurnHarnessGame;
  readonly rules: GameRules;
  readonly choose: BotChoose;
};

type PlayState = {
  position: string;
  history: string;
  readonly actions: string[];
};

function botAccepted(
  seating: BotSeating,
  state: PlayState,
  action: string
): PlayedMove {
  const { game, rules } = seating;
  const played = rules.play(
    state.position,
    action,
    state.history,
    state.actions
  );
  must(
    committingAt(game, state.position) ||
      offered(
        game,
        { rules, position: state.position },
        action,
        () => played !== null
      ),
    `a bot chose ${action} at ${state.position}`
  );
  return mustBe(played, `the bot's ${action} was refused`);
}

function botPlayout(
  seating: BotSeating,
  difficulties: readonly BotDifficulty[],
  draws: readonly number[]
): void {
  const { game, rules, choose } = seating;
  const state: PlayState = {
    position: rules.initial(),
    history: '',
    actions: [],
  };
  for (let ply = 0; ply < BOT_PLIES; ply++) {
    const legal = rules.legal(state.position);
    const chosen = seatsProposal(game, state.position, (at, hand) =>
      choose(
        at,
        present(difficulties[ply % difficulties.length], 'a bot difficulty'),
        () => present(draws[ply % draws.length], 'a bot draw'),
        hand
      )
    );
    if (legal.length === 0) {
      must(chosen === null, 'a bot moved in a finished game');
      return;
    }
    const action = mustBe(
      chosen,
      `a bot chose ${String(chosen)} at ${state.position}`
    );
    const played = botAccepted(seating, state, action);
    state.actions.push(action);
    state.position = played.position;
    state.history = played.history;
    if (played.winner !== null) return;
  }
}

export function gameBotLaws(
  game: TurnHarnessGame,
  params?: AssertPropertyParams
): readonly GameLaw[] {
  const rules = playedRulesOf(game);
  const gameSessions = game.shared.turnGame.capabilities['vs-bot'];
  if (gameSessions === undefined) return [];
  const { bots } = gameSessions;
  const choose = bots.choose;
  if (choose === undefined)
    throw new Error('turn-game bot laws require turn choices');
  const strengths: readonly BotDifficulty[] =
    bots.difficulties.length === 0
      ? [DEFAULT_BOT_DIFFICULTY]
      : bots.difficulties;
  const seats = gameSides(rules).length;
  return [
    law(game, 'each strength is offered once', () =>
      must(
        new Set(bots.difficulties).size === bots.difficulties.length,
        'a strength is offered twice'
      )
    ),
    law(
      game,
      'bots in every declared seat play only legal actions until the game finishes',
      () =>
        assertProperty(
          `${game.label}: bots`,
          fc.property(
            fc.array(fc.constantFrom(...strengths), {
              minLength: seats,
              maxLength: seats,
            }),
            fc.array(draw, { minLength: 1, maxLength: 8 }),
            (difficulties, draws) =>
              botPlayout({ game, rules, choose }, difficulties, draws)
          ),
          params
        )
    ),
  ];
}
