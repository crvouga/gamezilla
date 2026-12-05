import { describe, expect, test } from 'bun:test';
import { validateGoalGate } from '../goal/goal-manifest';

const bindingPath =
  'libs/games-harness-ts/tests/quint/game-session-play.binding.ts';
const fixturePath =
  'libs/games-harness-ts/tests/quint/fixtures/partition.itf.json';
const binding = `
import { bindQuintModel } from '@pkgs/quint-shared-ts/registry';
import trace from './fixtures/partition.itf.json';
bindQuintModel<World>({
  model: 'game-session-play',
  regressions: [
    // regression: partition-spends-time
    { id: 'partition-spends-time', title: 'Offline picture', seed: '0x67932', itf: trace },
  ],
  actions: { init: setup, _loseConnection: partition },
  observe: read,
});`;
const history = JSON.stringify({
  vars: ['ply', 'mbt::actionTaken', 'mbt::nondetPicks'],
  states: [
    { ply: 0, 'mbt::actionTaken': 'init', 'mbt::nondetPicks': {} },
    {
      ply: 0,
      'mbt::actionTaken': '_loseConnection',
      'mbt::nondetPicks': { actor: { tag: 'Some', value: 'bob' } },
    },
  ],
});

function gate(source: string, fixture: string | null = history) {
  const proofs = new Map<string, string>([[bindingPath, source]]);
  if (fixture !== null) proofs.set(fixturePath, fixture);
  return validateGoalGate({
    knownBugs: [
      {
        id: 'partition-spends-time',
        summary: 'Partition must retain the last picture at the same instant.',
        regressionTest: bindingPath,
      },
    ],
    proofFiles: { owns: () => true, read: (path) => proofs.get(path) ?? null },
  });
}

describe('canonical Quint regression proof', () => {
  test('nested Quint world types retain a literal regression registration', () => {
    // regression: known-bug-gate-rejects-nested-quint-world
    expect(
      gate(
        binding.replace('bindQuintModel<World>(', 'bindQuintModel<Run<World>>(')
      )
    ).toEqual([]);
  });
  test('an unclosed nested world type cannot satisfy a literal registration', () => {
    expect(
      gate(
        binding.replace('bindQuintModel<World>(', 'bindQuintModel<Run<World>(')
      )
    ).not.toEqual([]);
  });
  test('a registered literal history guards the concrete failing input', () => {
    // regression: known-bug-gate-rejects-pinned-quint
    expect(gate(binding)).toEqual([]);
  });
  test('shorthand actions register under their own names', () => {
    // regression: known-bug-gate-rejects-shorthand-quint-actions
    const shorthand = binding.replace(
      'actions: { init: setup, _loseConnection: partition }',
      'actions: { init: setup, _loseConnection }'
    );
    expect(gate(shorthand)).toEqual([]);
    expect(
      gate(shorthand.replace('_loseConnection }', 'partition }'))
    ).not.toEqual([]);
    expect(
      gate(shorthand.replace('_loseConnection }', '...partition }'))
    ).not.toEqual([]);
  });
  test('a marker alone is not a registered regression', () => {
    expect(gate('// regression: partition-spends-time')).not.toEqual([]);
  });
  test('a seed without the literal ITF input cannot guard a regression', () => {
    expect(gate(binding.replace('itf: trace', 'seedOnly: trace'))).not.toEqual(
      []
    );
  });
  test('an unrelated registration cannot satisfy the bug marker', () => {
    expect(
      gate(binding.replace("id: 'partition-spends-time'", "id: 'other-bug'"))
    ).not.toEqual([]);
  });
  test('commented registration cannot satisfy the marker', () => {
    expect(gate(`/* ${binding} */`)).not.toEqual([]);
  });
});

describe('canonical Quint regression proof: fixtures and histories', () => {
  test('missing or malformed fixtures fail the proof', () => {
    expect(gate(binding, null)).not.toEqual([]);
    expect(gate(binding, '{broken')).not.toEqual([]);
  });
  test('an empty history or init alone does not pin the failing action', () => {
    expect(
      gate(binding, JSON.stringify({ vars: ['mbt::actionTaken'], states: [] }))
    ).not.toEqual([]);
    expect(
      gate(
        binding,
        JSON.stringify({
          vars: ['mbt::actionTaken'],
          states: [{ 'mbt::actionTaken': 'init' }],
        })
      )
    ).not.toEqual([]);
  });
  test('a history must begin with init and replay registered actions', () => {
    expect(
      gate(binding, history.replace('"init"', '"_loseConnection"'))
    ).not.toEqual([]);
    expect(
      gate(binding, history.replace('"_loseConnection"', '"unregistered"'))
    ).not.toEqual([]);
  });
  test('an imported generated trace is not a pinned JSON fixture', () => {
    expect(
      gate(binding.replace('partition.itf.json', 'partition.ts'))
    ).not.toEqual([]);
  });
  test('a literal regression still requires its own marker', () => {
    expect(
      gate(binding.replace('// regression: partition-spends-time', ''))
    ).not.toEqual([]);
  });
  test('a string containing the marker is not the required comment', () => {
    expect(
      gate(
        binding.replace(
          '// regression: partition-spends-time',
          "title: '// regression: partition-spends-time',"
        )
      )
    ).not.toEqual([]);
  });
  test('repeated init does not pin an action that exposed the bug', () => {
    expect(
      gate(binding, history.replace('"_loseConnection"', '"init"'))
    ).not.toEqual([]);
  });
});

describe('canonical Quint regression proof: imports', () => {
  test('mixed named imports retain the unaliased runtime registration', () => {
    // regression: known-bug-gate-rejects-pinned-quint
    const mixed = binding.replace(
      '{ bindQuintModel }',
      '{ bindQuintModel, type Picks }'
    );
    expect(gate(mixed)).toEqual([]);
    expect(
      gate(
        mixed.replace(
          'bindQuintModel, type Picks',
          'bindQuintModel as localBinding, type Picks'
        )
      )
    ).not.toEqual([]);
    expect(
      gate(
        mixed.replace(
          'bindQuintModel, type Picks',
          'type bindQuintModel, type Picks'
        )
      )
    ).not.toEqual([]);
  });
});
