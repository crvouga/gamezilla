import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { LogEntry, RoomError } from '@pkgs/room-root-shared-ts/types';

export type WaitOptions = { readonly signal?: AbortSignal; readonly timeoutMs?: number };
export type CommandResult =
  | { readonly kind: 'committed'; readonly entries: readonly LogEntry[]; readonly throughSeq: number }
  | { readonly kind: 'refused'; readonly source: 'local' | 'server'; readonly error: RoomError }
  | { readonly kind: 'unknown'; readonly reason: 'aborted' | 'timeout' | 'closed' | 'invalidated' };

export interface CommandReceipt {
  readonly id: string | null;
  readonly error: RoomError | null;
  wait(options?: WaitOptions): Promise<CommandResult>;
}

export function refused(error: RoomError): CommandReceipt {
  return { id: null, error, wait: async () => ({kind: 'refused', source: 'local', error}) };
}

// A deadline belongs to a single observer. Retrying wait never resubmits the command.
export function pendingReceipt(id: string, timers: Timers) {
  let outcome: CommandResult | undefined;
  const observers = new Set<(result: CommandResult) => void>();
  const receipt: CommandReceipt = {
    id, error: null,
    wait({signal, timeoutMs} = {}) {
      if (outcome !== undefined) return Promise.resolve(outcome);
      return new Promise<CommandResult>(resolve => {
        let timer: unknown;
        const abort = () => finish({kind:'unknown',reason:'aborted'});
        function finish(result: CommandResult) {
          observers.delete(finish);
          signal?.removeEventListener('abort',abort);
          if (timer !== undefined) timers.clearTimeout(timer);
          resolve(result);
        }
        if (signal?.aborted) return abort();
        observers.add(finish);
        signal?.addEventListener('abort',abort);
        if (timeoutMs !== undefined) timer = timers.setTimeout(() => finish({kind:'unknown',reason:'timeout'}),timeoutMs);
      });
    },
  };
  return { receipt, settle(result: CommandResult) {
    if (outcome !== undefined) return;
    outcome = result;
    for (const finish of observers) finish(result);
  }};
}
