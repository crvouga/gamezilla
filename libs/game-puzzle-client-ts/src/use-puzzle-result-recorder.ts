import type { PuzzleOutcomeKind } from '@libs/game-puzzle-shared-ts/interaction-entities';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createSignal,
  onCleanup,
  untrack,
} from 'solid-js';

export type ResultRecorderArgs = {
  readonly recorder: {
    readonly puzzleId: Accessor<string>;
    readonly interactionsReady: Accessor<boolean>;
    readonly canRecord: Accessor<boolean>;
    readonly result: Accessor<{
      readonly owner: string | null;
      readonly attempt: string | null;
      readonly outcome: PuzzleOutcomeKind | null;
      readonly score: number | null;
    }>;
  };
  readonly myId: Accessor<string>;
  readonly finalize: (
    kind: PuzzleOutcomeKind,
    score: 0 | 500 | 1000
  ) => Promise<void>;
  readonly reportFailure: (error: unknown) => void;
};

type Decided = {
  readonly key: string;
  readonly outcome: PuzzleOutcomeKind;
  readonly score: 0 | 500 | 1000;
};

const RETRY_DELAY_MS = 1_000;

function decidedResult(args: ResultRecorderArgs): Decided | null {
  const r = args.recorder;
  const result = r.result();
  const key = result.attempt;
  const score = result.score;
  if (score !== 0 && score !== 500 && score !== 1000) return null;
  if (
    key === null ||
    result.owner !== args.myId() ||
    !r.canRecord() ||
    !r.interactionsReady() ||
    result.outcome === null
  )
    return null;
  return { key, outcome: result.outcome, score };
}

function createResultWriter(ports: {
  readonly finalize: ResultRecorderArgs['finalize'];
  readonly reportFailure: ResultRecorderArgs['reportFailure'];
  readonly timers: ReturnType<typeof useTimers>;
  readonly requestRetry: () => void;
}) {
  const finished = new Set<string>();
  const writing = new Set<string>();
  let retry: unknown = null;
  let disposed = false;
  const scheduleRetry = (): void => {
    if (disposed) return;
    retry = ports.timers.setTimeout(() => {
      retry = null;
      ports.requestRetry();
    }, RETRY_DELAY_MS);
  };
  return {
    write({ key, outcome, score }: Decided): void {
      if (finished.has(key) || writing.has(key)) return;
      writing.add(key);
      void ports
        .finalize(outcome, score)
        .then(() => {
          finished.add(key);
        })
        .catch((error: unknown) => {
          ports.reportFailure(error);
          scheduleRetry();
        })
        .finally(() => {
          writing.delete(key);
        });
    },
    dispose(): void {
      disposed = true;
      if (retry !== null) ports.timers.clearTimeout(retry);
    },
  };
}

export function usePuzzleResultRecorder(args: ResultRecorderArgs): () => void {
  const timers = useTimers();
  const [revision, revise] = createSignal(0);
  const writer = createResultWriter({
    finalize: args.finalize,
    reportFailure: args.reportFailure,
    timers,
    requestRetry: () => revise((n) => n + 1),
  });
  onCleanup(() => writer.dispose());
  createEffect(
    () => {
      void revision();
      return decidedResult(args);
    },
    (result) => {
      if (result !== null) untrack(() => writer.write(result));
    }
  );
  return () => {
    const result = decidedResult(args);
    if (result !== null) writer.write(result);
  };
}
