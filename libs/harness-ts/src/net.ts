import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import {
  type HttpFaultStage,
  HttpResponseFaults,
} from './http-response-faults';

export function harnessPartitionedError(from: string, to: string): TypeError {
  const err = new TypeError(`harness partition: ${from} ↛ ${to}`);
  err.name = 'HarnessPartitionedError';
  return err;
}

export function harnessCrashedError(id: string): TypeError {
  const err = new TypeError(`harness crash: ${id}`);
  err.name = 'HarnessCrashedError';
  return err;
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

type Reachability = {
  readonly crashed: ReadonlySet<string>;
  readonly partitions: ReadonlySet<string>;
  readonly isPartitioned: ((a: string, b: string) => boolean) | undefined;
};

function assertReachableIn(
  state: Reachability,
  from: string,
  to: string
): void {
  if (state.crashed.has(from)) throw harnessCrashedError(from);
  if (state.crashed.has(to)) throw harnessCrashedError(to);
  if (from !== to && state.partitions.has(pairKey(from, to))) {
    throw harnessPartitionedError(from, to);
  }
  if (from !== to && state.isPartitioned?.(from, to) === true) {
    throw harnessPartitionedError(from, to);
  }
}

function isPartitionedIn(state: Reachability, a: string, b: string): boolean {
  if (a === b) return false;
  return (
    state.partitions.has(pairKey(a, b)) || state.isPartitioned?.(a, b) === true
  );
}

function isReachableIn(state: Reachability, from: string, to: string): boolean {
  try {
    assertReachableIn(state, from, to);
    return true;
  } catch {
    return false;
  }
}

function createChangeNotifier() {
  const listeners = new Set<() => void>();
  return {
    changed: (): void => {
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function healPartitions(
  partitions: Set<string>,
  a: string | undefined,
  b: string | undefined
): void {
  if (a === undefined) {
    partitions.clear();
    return;
  }
  if (b === undefined) {
    for (const key of [...partitions]) {
      if (key.startsWith(`${a}|`) || key.endsWith(`|${a}`)) {
        partitions.delete(key);
      }
    }
    return;
  }
  partitions.delete(pairKey(a, b));
}

export function createHarnessNet(opts?: {
  readonly isPartitioned?: (a: string, b: string) => boolean;
}) {
  const httpFaults = new HttpResponseFaults();
  const crashed = new Set<string>();
  const partitions = new Set<string>();
  const { changed, subscribe } = createChangeNotifier();
  const reachability: Reachability = {
    crashed,
    partitions,
    isPartitioned: opts?.isPartitioned,
  };
  const assertReachable = (from: string, to: string): void =>
    assertReachableIn(reachability, from, to);
  const isReachable = (from: string, to: string): boolean =>
    isReachableIn(reachability, from, to);

  return {
    holdHttp: httpFaults.hold,
    releaseHttp: httpFaults.release,
    dispose: httpFaults.dispose,
    crash(id: string): void {
      crashed.add(id);
      changed();
    },
    restart(id: string): void {
      crashed.delete(id);
      changed();
    },
    partition(a: string, b: string): void {
      partitions.add(pairKey(a, b));
      changed();
    },
    heal(a?: string, b?: string): void {
      healPartitions(partitions, a, b);
      changed();
    },
    subscribe,
    wrapHop(
      fromId: string,
      toId: string,
      inner: ServerHttp,
      stage: HttpFaultStage = 'direct'
    ): ServerHttp {
      return httpFaults.wrap(
        fromId,
        () => assertReachable(fromId, toId),
        inner,
        stage
      );
    },
    assertReachable,
    isReachable,
    isPartitioned: (a: string, b: string) =>
      isPartitionedIn(reachability, a, b),
    isCrashed(id: string): boolean {
      return crashed.has(id);
    },
  };
}

export type HarnessNet = ReturnType<typeof createHarnessNet>;
