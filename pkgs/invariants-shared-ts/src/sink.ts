export type InvariantHit = {
  readonly id: string;
  readonly at: number;
  readonly details?: string;
};

export type InvariantSink = {
  readonly recordAlways: (id: string, at: number) => void;
  readonly recordSometimes: (id: string, at: number) => void;
  readonly recordReachable: (id: string, at: number, details?: string) => void;
  readonly recordUnreachable: (
    id: string,
    at: number,
    details?: string
  ) => void;
  readonly hits: () => readonly InvariantHit[];
  readonly sometimesHits: () => ReadonlyMap<string, number>;
  readonly reachableHits: () => ReadonlyMap<string, number>;
  readonly reset: () => void;
};

const NOOP_SINK: InvariantSink = {
  recordAlways: () => undefined,
  recordSometimes: () => undefined,
  recordReachable: () => undefined,
  recordUnreachable: () => undefined,
  hits: () => [],
  sometimesHits: () => new Map(),
  reachableHits: () => new Map(),
  reset: () => undefined,
};

function createRecordingSink(): InvariantSink {
  const hits: InvariantHit[] = [];
  const sometimes = new Map<string, number>();
  const reachable = new Map<string, number>();

  return {
    recordAlways(id, at) {
      hits.push({ id, at });
    },
    recordSometimes(id, at) {
      hits.push({ id, at });
      sometimes.set(id, (sometimes.get(id) ?? 0) + 1);
    },
    recordReachable(id, at, details) {
      hits.push({ id, at, ...(details !== undefined ? { details } : {}) });
      reachable.set(id, (reachable.get(id) ?? 0) + 1);
    },
    recordUnreachable(id, at, details) {
      hits.push({ id, at, ...(details !== undefined ? { details } : {}) });
    },
    hits: () => hits,
    sometimesHits: () => sometimes,
    reachableHits: () => reachable,
    reset() {
      hits.length = 0;
      sometimes.clear();
      reachable.clear();
    },
  };
}

type SinkBinding = {
  readonly bind: (sink?: InvariantSink) => InvariantSink;
  readonly unbind: () => void;
  readonly current: () => InvariantSink;
  readonly isBound: () => boolean;
};

function createSinkBinding(): SinkBinding {
  const state: { activeSink: InvariantSink; bound: boolean } = {
    activeSink: NOOP_SINK,
    bound: false,
  };

  return {
    bind(sink) {
      if (state.bound) {
        throw new Error('bindInvariantSink: sink already bound');
      }
      state.bound = true;
      state.activeSink = sink ?? createRecordingSink();
      return state.activeSink;
    },
    unbind() {
      state.activeSink = NOOP_SINK;
      state.bound = false;
    },
    current: () => state.activeSink,
    isBound: () => state.bound,
  };
}

const binding = createSinkBinding();

export function bindInvariantSink(sink?: InvariantSink): InvariantSink {
  return binding.bind(sink);
}

export function unbindInvariantSink(): void {
  binding.unbind();
}

export function currentInvariantSink(): InvariantSink {
  return binding.current();
}

export function isInvariantSinkBound(): boolean {
  return binding.isBound();
}
