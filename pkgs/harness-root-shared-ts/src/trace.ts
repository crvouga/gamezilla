import { present } from '@pkgs/assert-root-shared-ts/present';
import type { JsonValue } from './json';
import { assertJsonValue, canonicalJsonStringify } from './json';

export type TraceRecord =
  | {
      readonly type: 'choice';
      readonly id: string;
      readonly index: number;
      readonly size: number;
      readonly consumed: boolean;
    }
  | {
      readonly type: 'task_create';
      readonly taskId: number;
      readonly at: number;
      readonly label?: string;
    }
  | {
      readonly type: 'task_fire';
      readonly taskId: number;
      readonly at: number;
    }
  | {
      readonly type: 'network';
      readonly op: string;
      readonly from: string;
      readonly to: string;
      readonly detail?: JsonValue;
    };

export type TraceRecorder = {
  readonly enabled: boolean;
  readonly record: (e: TraceRecord) => void;
  readonly records: () => readonly TraceRecord[];
};

function formatRecord(r: TraceRecord): string {
  return canonicalJsonStringify(assertJsonValue(r));
}

export const NOOP_TRACE_RECORDER: TraceRecorder = {
  enabled: false,
  record() {},
  records: () => [],
};

export function createTraceRecorder(): TraceRecorder {
  const buf: TraceRecord[] = [];
  return {
    enabled: true,
    record(e) {
      buf.push(e);
    },
    records: () => buf.slice(),
  };
}

export function createTraceResolver(
  recorded: readonly TraceRecord[]
): TraceRecorder & { assertFullyConsumed: () => void } {
  let pos = 0;
  const check = (actual: TraceRecord): void => {
    if (pos >= recorded.length) {
      throw new Error(
        `Trace replay: extra record at ${pos}: ${formatRecord(actual)}`
      );
    }
    const expected = present(recorded[pos], 'recorded[pos]');
    if (formatRecord(expected) !== formatRecord(actual)) {
      throw new Error(
        `Trace replay divergence at ${pos}:\n` +
          `  expected: ${formatRecord(expected)}\n` +
          `  actual:   ${formatRecord(actual)}`
      );
    }
    pos += 1;
  };
  return {
    enabled: true,
    record: check,
    records: () => recorded.slice(0, pos),
    assertFullyConsumed() {
      if (pos !== recorded.length) {
        throw new Error(
          `Trace replay: only consumed ${pos}/${recorded.length} records`
        );
      }
    },
  };
}
