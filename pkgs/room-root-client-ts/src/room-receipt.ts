import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { LogEntry, RoomError } from '@pkgs/room-root-shared-ts/types';

export type WaitOptions = {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
};
export type CommandResult =
  | {
      readonly kind: 'committed';
      readonly entries: readonly LogEntry[];
      readonly throughSeq: number;
    }
  | {
      readonly kind: 'refused';
      readonly source: 'local' | 'server';
      readonly error: RoomError;
    }
  | {
      readonly kind: 'unknown';
      readonly reason: 'aborted' | 'timeout' | 'closed' | 'invalidated';
    };

export interface CommandReceipt {
  readonly id: string | null;
  readonly error: RoomError | null;
  wait(options?: WaitOptions): Promise<CommandResult>;
}

export function refused(error: RoomError): CommandReceipt {
  return {
    id: null,
    error,
    wait: () => Promise.resolve({ kind: 'refused', source: 'local', error }),
  };
}

export function listenForAbort(
  signal: AbortSignal | undefined,
  abort: () => void
) {
  signal?.addEventListener('abort', abort);
  return () => signal?.removeEventListener('abort', abort);
}

type Observer = (result: CommandResult) => void;

function observeResult(observers: Set<Observer>, listener: Observer) {
  observers.add(listener);
  return () => observers.delete(listener);
}

function pendingReceipt(id: string, timers: Timers) {
  let outcome: CommandResult | undefined;
  const observers = new Set<Observer>();
  const receipt: CommandReceipt = {
    id,
    error: null,
    wait({ signal, timeoutMs } = {}) {
      if (outcome !== undefined) return Promise.resolve(outcome);
      return new Promise<CommandResult>((resolve) => {
        let timer: unknown;
        const abort = () => finish({ kind: 'unknown', reason: 'aborted' });
        function finish(result: CommandResult) {
          stop();
          stopAbort();
          if (timer !== undefined) timers.clearTimeout(timer);
          resolve(result);
        }
        const stop = observeResult(observers, finish);
        const stopAbort = listenForAbort(signal, abort);
        if (signal?.aborted) return abort();
        if (timeoutMs !== undefined)
          timer = timers.setTimeout(
            () => finish({ kind: 'unknown', reason: 'timeout' }),
            timeoutMs
          );
      });
    },
  };
  return {
    receipt,
    settle(result: CommandResult) {
      if (outcome !== undefined) return;
      outcome = result;
      for (const finish of observers) finish(result);
    },
  };
}

export class Receipts {
  private readonly pending = new Map<
    string,
    ReturnType<typeof pendingReceipt>
  >();

  begin(id: string, timers: Timers): CommandReceipt {
    const entry = pendingReceipt(id, timers);
    this.pending.set(id, entry);
    return entry.receipt;
  }

  commit(
    id: string | undefined,
    entries: readonly LogEntry[],
    cursor: number
  ): void {
    if (id === undefined) return;
    const entry = this.pending.get(id);
    if (!entry) return;
    const throughSeq = entries.at(-1)?.seq ?? cursor;
    if (throughSeq > cursor) return;
    this.pending.delete(id);
    entry.settle({ kind: 'committed', entries, throughSeq });
  }

  reject(id: string, error: RoomError): void {
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    entry.settle({ kind: 'refused', source: 'server', error });
  }

  end(reason: 'closed' | 'invalidated'): void {
    for (const entry of this.pending.values())
      entry.settle({ kind: 'unknown', reason });
    this.pending.clear();
  }
}
