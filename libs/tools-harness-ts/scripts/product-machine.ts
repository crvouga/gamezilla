type State = {
  readonly id: string;
  readonly type?: string;
  readonly initial?: string;
  readonly states?: Readonly<Record<string, State>>;
  readonly on?: Readonly<Record<string, { readonly target: string }>>;
};

type Machine = State & {
  readonly meta: { readonly eventKinds: Readonly<Record<string, string>> };
};

const MAX_STATES = 4096;
const MAX_TRANSITIONS = 16384;

function entryStates(state: State, problems: string[]): State[] {
  const children = state.states ?? {};
  if (state.type === 'parallel') return Object.values(children);
  if (state.states === undefined && state.initial === undefined) return [];
  const initial = state.initial;
  const child =
    initial !== undefined && Object.hasOwn(children, initial)
      ? children[initial]
      : undefined;
  if (child !== undefined) return [child];
  problems.push(`${state.id}: invalid initial child ${initial ?? '(missing)'}`);
  return [];
}

function indexStates(root: Machine, problems: string[]) {
  const states: State[] = [root];
  const byId = new Map<string, State>();
  const parents = new Map<State, State>();
  const entries = new Map<State, State[]>();
  for (let i = 0; i < MAX_STATES; i++) {
    const state = states[i];
    if (state === undefined) break;
    if (byId.has(state.id)) problems.push(`Duplicate state id: ${state.id}`);
    byId.set(state.id, state);
    entries.set(state, entryStates(state, problems));
    for (const child of Object.values(state.states ?? {})) {
      if (states.length >= MAX_STATES)
        throw new RangeError('State limit exceeded');
      parents.set(child, state);
      states.push(child);
    }
  }
  return { states, byId, parents, entries };
}

type Graph = ReturnType<typeof indexStates>;

function transitions(root: Machine, graph: Graph, problems: string[]) {
  const targets = new Map<State, State[]>();
  let count = 0;
  for (const state of graph.states) {
    const edges: State[] = [];
    for (const [event, { target }] of Object.entries(state.on ?? {})) {
      if (++count > MAX_TRANSITIONS)
        throw new RangeError('Transition limit exceeded');
      if (!Object.hasOwn(root.meta.eventKinds, event))
        problems.push(`${state.id}: undeclared event ${event}`);
      const next = target.startsWith('#')
        ? graph.byId.get(target.slice(1))
        : undefined;
      if (next === undefined)
        problems.push(`${state.id} on ${event}: unknown target ${target}`);
      else edges.push(next);
    }
    targets.set(state, edges);
  }
  return targets;
}

function reachable(
  root: Machine,
  graph: Graph,
  targets: ReadonlyMap<State, State[]>
) {
  const active = new Set<State>();
  const entered = new Set<State>();
  const queue: { state: State; fromChild: State | undefined }[] = [];

  function enqueue(state: State | undefined, fromChild?: State) {
    if (state === undefined || entered.has(state)) return;
    if (fromChild !== undefined && active.has(state)) return;
    if (fromChild === undefined) entered.add(state);
    active.add(state);
    queue.push({ state, fromChild });
  }

  enqueue(root);
  for (let i = 0; i < 2 * MAX_STATES; i++) {
    const visit = queue[i];
    if (visit === undefined) break;
    const { state, fromChild } = visit;
    enqueue(graph.parents.get(state), state);
    for (const target of targets.get(state) ?? []) enqueue(target);
    if (fromChild !== undefined && state.type !== 'parallel') continue;
    for (const child of graph.entries.get(state) ?? []) {
      if (child !== fromChild) enqueue(child);
    }
  }
  return active;
}

export function productMachineProblems(root: Machine): string[] {
  const problems: string[] = [];
  const graph = indexStates(root, problems);
  const targets = transitions(root, graph, problems);
  const active = reachable(root, graph, targets);
  for (const state of graph.states) {
    if (!active.has(state)) problems.push(`Unreachable state: ${state.id}`);
  }
  return problems;
}
