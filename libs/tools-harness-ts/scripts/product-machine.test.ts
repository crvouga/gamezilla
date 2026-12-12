import { describe, expect, test } from 'bun:test';
import { productMachineProblems } from './product-machine';

const machine = {
  id: 'product',
  meta: { eventKinds: { Open: 'user', Close: 'user' } },
  initial: 'home',
  states: {
    home: { id: 'Home', on: { Open: { target: '#Details' } } },
    workspace: {
      id: 'Workspace',
      type: 'parallel',
      states: {
        app: {
          id: 'App',
          initial: 'details',
          states: { details: { id: 'Details' } },
          on: { Close: { target: '#Home' } },
        },
        user: { id: 'User' },
      },
    },
  },
};

describe('product machine graph checks', () => {
  test('an unvisited sibling stays unreachable even with a self-loop', () => {
    const isolated = { id: 'Isolated', on: { Open: { target: '#Isolated' } } };
    expect(
      productMachineProblems({
        ...machine,
        states: { ...machine.states, isolated },
      })
    ).toEqual(['Unreachable state: Isolated']);
  });

  test('a nested transition must name an existing global id', () => {
    const workspace = {
      ...machine.states.workspace,
      on: { Close: { target: '#Missing' } },
    };
    expect(
      productMachineProblems({
        ...machine,
        states: { ...machine.states, workspace },
      })
    ).toEqual(['Workspace on Close: unknown target #Missing']);
  });

  test('even unreachable transitions need declared events and targets', () => {
    const orphan = { id: 'Orphan', on: { Typo: { target: '#Gone' } } };
    expect(
      productMachineProblems({
        ...machine,
        states: { ...machine.states, orphan },
      })
    ).toEqual([
      'Orphan: undeclared event Typo',
      'Orphan on Typo: unknown target #Gone',
      'Unreachable state: Orphan',
    ]);
  });

  test('duplicate ids make global targets ambiguous', () => {
    const states = { ...machine.states, other: { id: 'Details' } };
    expect(productMachineProblems({ ...machine, states })).toContain(
      'Duplicate state id: Details'
    );
  });
});

describe('product machine entry', () => {
  test('a deep target activates ancestors and parallel siblings', () => {
    expect(productMachineProblems(machine)).toEqual([]);
  });

  test('direct entry follows local initial keys in all parallel regions', () => {
    const home = { id: 'Home', on: { Open: { target: '#Workspace' } } };
    expect(
      productMachineProblems({
        ...machine,
        states: { ...machine.states, home },
      })
    ).toEqual([]);
  });

  test('entering a descendant bypasses the default until its parent is targeted', () => {
    const app = {
      id: 'App',
      initial: 'start',
      states: { start: { id: 'Start' }, details: { id: 'Details' } },
    };
    const states = { home: machine.states.home, app };
    expect(productMachineProblems({ ...machine, states })).toEqual([
      'Unreachable state: Start',
    ]);
    const reenter = { ...app, on: { Close: { target: '#App' } } };
    expect(
      productMachineProblems({
        ...machine,
        states: { ...states, app: reenter },
      })
    ).toEqual([]);
  });

  test('an initial key must belong to the immediate parent', () => {
    expect(
      productMachineProblems({ ...machine, initial: 'details' })
    ).toContain('product: invalid initial child details');
  });

  test('oversized machines fail instead of returning partial results', () => {
    const states = Object.fromEntries(
      Array.from({ length: 4096 }, (_, i) => [String(i), { id: String(i) }])
    );
    expect(() =>
      productMachineProblems({ ...machine, initial: '0', states })
    ).toThrow('State limit exceeded');
  });
});
