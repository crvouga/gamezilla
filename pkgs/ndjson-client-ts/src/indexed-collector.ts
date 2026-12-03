import type {
  NdjsonErrorFrame,
  NdjsonFrame,
} from '@pkgs/ndjson-shared-ts/frames';
import { IndexedNdjsonStreamError } from './stream-error';

export type OnNdjsonErrorFrame = (frame: NdjsonErrorFrame) => void;

type IndexedError = {
  readonly status: number;
  readonly message: string;
  readonly index: number;
  readonly kind: string | undefined;
  readonly context: Record<string, unknown> | undefined;
};

export class IndexedNdjsonCollector<T> {
  private readonly results: (T | undefined)[];
  private firstError: IndexedError | null = null;
  private sawEnd = false;
  private readonly onErrorFrame: OnNdjsonErrorFrame | undefined;

  constructor(
    private readonly expected: number,
    options?: { onErrorFrame?: OnNdjsonErrorFrame }
  ) {
    if (!Number.isInteger(expected) || expected < 0) {
      throw new Error(
        `IndexedNdjsonCollector: expected must be a non-negative integer (got ${String(expected)})`
      );
    }
    this.results = new Array<T | undefined>(expected).fill(undefined);
    this.onErrorFrame = options?.onErrorFrame;
  }

  push(frame: NdjsonFrame<T>): void {
    if (this.sawEnd) {
      throw new Error(
        `ndjson: frame received after end marker (frameKind=${frame.frame})`
      );
    }
    if (frame.frame === 'end') {
      this.sawEnd = true;
      return;
    }
    if (frame.frame === 'error') {
      this.recordError(frame);
      return;
    }
    if (frame.index < 0 || frame.index >= this.expected) {
      throw new Error(
        `ndjson: result frame index out of range (index=${frame.index}, expected=${this.expected})`
      );
    }
    this.results[frame.index] = frame.result;
  }

  private recordError(frame: NdjsonErrorFrame): void {
    if (this.onErrorFrame !== undefined) this.onErrorFrame(frame);
    if (this.firstError !== null) return;
    this.firstError = {
      status: frame.status,
      message: frame.message,
      index: frame.index,
      kind: frame.kind,
      context: frame.context,
    };
  }

  finalize(): T[] {
    if (this.firstError !== null) {
      const e = this.firstError;
      throw new IndexedNdjsonStreamError({
        status: e.status,
        index: e.index,
        message: e.message,
        ...(e.kind !== undefined ? { kind: e.kind } : {}),
        ...(e.context !== undefined ? { context: e.context } : {}),
      });
    }
    if (!this.sawEnd) {
      throw new Error(
        `ndjson: stream ended without \`end\` frame (truncated transport, expected=${this.expected})`
      );
    }
    const out: T[] = new Array<T>(this.expected);
    for (let i = 0; i < this.expected; i++) {
      const r = this.results[i];
      if (r === undefined) {
        throw new Error(
          `ndjson: producer omitted a result frame (index=${i}, expected=${this.expected})`
        );
      }
      out[i] = r;
    }
    return out;
  }
}
