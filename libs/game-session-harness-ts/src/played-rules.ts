import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  DealtHandsRules,
  GameRules,
  GameSetups,
  GameSide,
  PrivateSetupRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { GAME_SIDES, gameSides } from '@pkgs/turn-game-shared-ts/game-rules';

export function playedRules(rules: GameRules, setups: GameSetups): GameRules;
export function playedRules(rules: GameRules): GameRules;
export function playedRules(rules: GameRules, setups?: GameSetups): GameRules {
  const setup = rules.setup;
  if (setup === undefined) return rules;
  if (setups === undefined)
    throw new Error(
      `${rules.id}: playing a game with private setups needs both setups`
    );
  return resolving(rules, setup, setups);
}

function resolving(
  rules: GameRules,
  setup: PrivateSetupRules,
  setups: GameSetups
): GameRules {
  const resolved = (proposals: readonly string[], ply: number): string[] => {
    let position = rules.initial();
    const actions: string[] = [];
    for (const proposal of proposals.slice(0, ply)) {
      const action = setup.resolve(position, proposal, setups);
      const played =
        action === null ? null : rules.play(position, action, '', actions);
      if (action === null || played === null) break;
      actions.push(action);
      position = played.position;
    }
    return actions;
  };
  return {
    id: rules.id,
    recognizes: rules.recognizes,
    initial: rules.initial,
    legal: rules.legal,
    canWin: rules.canWin,
    play: (position, proposal, history, actions) => {
      const action = setup.resolve(position, proposal, setups);
      return action === null
        ? null
        : rules.play(
            position,
            action,
            history,
            resolved(actions, actions.length)
          );
    },
    replay: (proposals, ply) => rules.replay(resolved(proposals, ply), ply),
    moves: (position, history, proposals) =>
      rules.moves(position, history, resolved(proposals, proposals.length)),
  };
}

export type KnownDeal = {
  readonly draws: readonly number[];
  readonly hidden: string;
  readonly hands?: readonly Readonly<Partial<Record<GameSide, string>>>[];
};

type KnownGame = {
  readonly label: string;
  readonly shared: { readonly turnGame: { readonly rules: GameRules } };
  readonly fixtures: {
    readonly setups?: GameSetups;
    readonly knownDeal?: KnownDeal;
  };
};

export function scriptedRandom(draws: readonly number[]): () => number {
  let next = 0;
  return () => draws[Math.min(next++, draws.length - 1)] ?? 0;
}

export function playedRulesOf(game: KnownGame): GameRules {
  const rules = game.shared.turnGame.rules;
  if (rules.hands !== undefined) {
    const deal = game.fixtures.knownDeal;
    if (deal === undefined)
      throw new Error(
        `${game.label}: a game with dealt hands names a known deal (fixtures.knownDeal)`
      );
    return dealtRules(rules, rules.hands, deal.hidden);
  }
  if (rules.setup === undefined) return rules;
  const setups = game.fixtures.setups;
  if (setups === undefined)
    throw new Error(
      `${game.label}: a game with private setups names two known setups (fixtures.setups)`
    );
  return playedRules(rules, setups);
}

function recordedSetupMove(
  game: KnownGame,
  position: string,
  proposal: string
): string {
  const rules = game.shared.turnGame.rules;
  const setups = game.fixtures.setups;
  if (rules.setup === undefined || setups === undefined) return proposal;
  const action = rules.setup.resolve(position, proposal, setups);
  if (action === null)
    throw new Error(`${game.label}: ${proposal} is not a move at ${position}`);
  return action;
}

export function recordedMove(
  game: KnownGame,
  position: string,
  proposal: string,
  before: readonly string[] = []
): string {
  if (game.shared.turnGame.rules.hands !== undefined)
    return present(
      recordedLine(game, [...before, proposal]).at(-1),
      'recordedLine(game, [...before, proposal]).at(-1)'
    );
  return recordedSetupMove(game, position, proposal);
}

export function recordedLine(
  game: KnownGame,
  proposals: readonly string[]
): string[] {
  const rules = game.shared.turnGame.rules;
  if (rules.setup === undefined && rules.hands === undefined)
    return [...proposals];
  if (rules.hands !== undefined) {
    const played = playedRulesOf(game);
    const resolved = handsLine(rules, rules.hands, {
      hidden: present(game.fixtures.knownDeal, 'game.fixtures.knownDeal')
        .hidden,
      proposals,
    });
    if (resolved.actions.length !== proposals.length)
      throw new Error(
        `${game.label}: ${proposals[resolved.actions.length]} is not a move of ${played.id}`
      );
    return [...resolved.actions];
  }
  let position = rules.initial();
  let history = '';
  const actions: string[] = [];
  for (const proposal of proposals) {
    const action = recordedSetupMove(game, position, proposal);
    const played = rules.play(position, action, history, actions);
    if (played === null)
      throw new Error(
        `${game.label}: ${proposal} is not a move at ${position}`
      );
    actions.push(action);
    position = played.position;
    history = played.history;
  }
  return actions;
}

const COMMITMENTS = 'commit:';

export function committedProposal(commitments: readonly string[]): string {
  return `${COMMITMENTS}${commitments.join('|')}`;
}

export function splitCommittedProposal(
  proposal: string
): readonly string[] | null {
  return proposal.startsWith(COMMITMENTS)
    ? proposal.slice(COMMITMENTS.length).split('|')
    : null;
}

function committingSides(
  hands: DealtHandsRules,
  position: string
): readonly GameSide[] {
  return hands.commit?.sides(position) ?? [];
}

function resolveDealt(
  hands: DealtHandsRules,
  position: string,
  proposal: string,
  hidden: string
): { readonly action: string; readonly hidden: string } | null {
  const sides = committingSides(hands, position);
  if (sides.length === 0 || hands.commit === undefined) {
    const resolution = hands.resolve(position, proposal, hidden);
    return 'refusal' in resolution ? null : resolution;
  }
  if (!proposal.startsWith(COMMITMENTS)) return null;
  const parts = proposal.slice(COMMITMENTS.length).split('|');
  if (parts.length !== sides.length) return null;
  const commitments: Partial<Record<GameSide, string>> = {};
  for (const [index, side] of sides.entries()) {
    const accepted = hands.commit.accept(
      position,
      side,
      hands.hand(hidden, side),
      present(parts[index], 'parts[index]')
    );
    if ('refusal' in accepted) return null;
    commitments[side] = accepted.commitment;
  }
  return hands.commit.resolve(position, commitments, hidden);
}

function dealtLegal(
  hands: DealtHandsRules,
  at: {
    readonly position: string;
    readonly hidden: string;
    readonly turn: GameSide;
  }
): readonly string[] {
  const sides = committingSides(hands, at.position);
  if (sides.length === 0)
    return hands.proposals(at.position, hands.hand(at.hidden, at.turn));
  const options = sides.map((side) =>
    hands.proposals(at.position, hands.hand(at.hidden, side))
  );
  if (options.some((own) => own.length === 0)) return [];
  const count = Math.max(...options.map((own) => own.length));
  return Array.from({ length: count }, (_, i) =>
    committedProposal(
      options.map((own) => present(own[i % own.length], 'own[i % own.length]'))
    )
  );
}

const SEPARATOR = '\n';

export function dealtPosition(
  position: string,
  hidden: string,
  turn: GameSide
): string {
  return [position, hidden, turn].join(SEPARATOR);
}

function gameSideNamed(value: string): GameSide {
  const side = GAME_SIDES.find((candidate) => candidate === value);
  if (side === undefined) throw new Error(`${value} is not a side of a game`);
  return side;
}

export function splitDealtPosition(composite: string): {
  readonly position: string;
  readonly hidden: string;
  readonly turn: GameSide;
} {
  const [position = '', hidden = '', turn = 'white'] =
    composite.split(SEPARATOR);
  return { position, hidden, turn: gameSideNamed(turn) };
}

export function publicPosition(position: string): string {
  return splitDealtPosition(position).position;
}

type HandsLine = {
  readonly actions: readonly string[];
  readonly position: string;
  readonly hidden: string;
  readonly turn: GameSide;
  readonly history: string;
};

function handsLine(
  rules: GameRules,
  hands: DealtHandsRules,
  line: {
    readonly hidden: string;
    readonly proposals: readonly string[];
    readonly from?: {
      readonly proposals: readonly string[];
      readonly state: HandsLine;
    };
  }
): HandsLine {
  const from = line.from;
  const continues =
    from !== undefined &&
    from.state.actions.length === from.proposals.length &&
    from.proposals.length <= line.proposals.length &&
    from.proposals.every((proposal, i) => proposal === line.proposals[i]);
  let state: HandsLine = continues
    ? from.state
    : {
        actions: [],
        position: rules.initial(),
        hidden: line.hidden,
        turn: present(gameSides(rules)[0], 'gameSides(rules)[0]'),
        history: '',
      };
  for (const proposal of line.proposals.slice(state.actions.length)) {
    const resolution = resolveDealt(
      hands,
      state.position,
      proposal,
      state.hidden
    );
    if (resolution === null) break;
    const played = rules.play(
      state.position,
      resolution.action,
      state.history,
      state.actions
    );
    if (played === null) break;
    state = {
      actions: [...state.actions, resolution.action],
      position: played.position,
      hidden: resolution.hidden,
      turn: played.turn,
      history: played.history,
    };
  }
  return state;
}

type LineOf = (proposals: readonly string[], ply?: number) => HandsLine;

function handsLineReader(
  rules: GameRules,
  hands: DealtHandsRules,
  hidden: string
): LineOf {
  let last: { proposals: readonly string[]; state: HandsLine } | undefined;
  return (proposals, ply = proposals.length) => {
    const wanted = proposals.slice(0, ply);
    const state = handsLine(rules, hands, {
      hidden,
      proposals: wanted,
      ...(last === undefined ? {} : { from: last }),
    });
    last = { proposals: wanted, state };
    return state;
  };
}

function compositeOf(state: HandsLine): string {
  return dealtPosition(state.position, state.hidden, state.turn);
}

function dealtLegalAt(
  rules: GameRules,
  hands: DealtHandsRules,
  position: string
): readonly string[] {
  const at = splitDealtPosition(position);
  if (
    rules.legal(at.position).length === 0 &&
    committingSides(hands, at.position).length === 0
  )
    return [];
  return dealtLegal(hands, at);
}

function dealtMoves(
  rules: GameRules,
  line: LineOf,
  proposals: readonly string[]
): ReturnType<GameRules['moves']> {
  return proposals.flatMap((_, ply) => {
    const before = line(proposals, ply);
    const after = line(proposals, ply + 1);
    if (after.actions.length !== ply + 1) return [];
    const label =
      rules.moves(after.position, after.history, after.actions).at(-1)?.label ??
      '';
    return [{ label, before: compositeOf(before), after: compositeOf(after) }];
  });
}

function dealtRules(
  rules: GameRules,
  hands: DealtHandsRules,
  hidden: string
): GameRules {
  const line = handsLineReader(rules, hands, hidden);
  return {
    id: rules.id,
    ...(rules.sides === undefined ? {} : { sides: rules.sides }),
    recognizes: (position) =>
      rules.recognizes(splitDealtPosition(position).position),
    initial: () => compositeOf(line([])),
    legal: (position) => dealtLegalAt(rules, hands, position),
    canWin: (position, side) =>
      rules.canWin(splitDealtPosition(position).position, side),
    play: (position, proposal, history, proposals) => {
      const at = splitDealtPosition(position);
      const before = line(proposals);
      const resolution = resolveDealt(hands, at.position, proposal, at.hidden);
      if (resolution === null) return null;
      const played = rules.play(
        at.position,
        resolution.action,
        history,
        before.actions
      );
      return played === null
        ? null
        : {
            ...played,
            position: dealtPosition(
              played.position,
              resolution.hidden,
              played.turn
            ),
          };
    },
    replay: (proposals, ply) => compositeOf(line(proposals, ply)),
    moves: (_position, _history, proposals) =>
      dealtMoves(rules, line, proposals),
  };
}
