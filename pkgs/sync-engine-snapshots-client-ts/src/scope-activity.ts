export type ScopeFailure = 'incompatible' | 'invalid' | 'error';

export type ScopeActivity = {
  readonly refreshing: boolean;
  readonly retryAfterMs: number | null;
  readonly failure: ScopeFailure | null;
};

const IDLE: ScopeActivity = {
  refreshing: false,
  retryAfterMs: null,
  failure: null,
};

export type ScopeActivityStore = ReturnType<typeof createScopeActivity>;

export function createScopeActivity() {
  const states = new Map<string, ScopeActivity>();
  const listeners = new Map<string, Set<() => void>>();
  const publish = (scope: string): void => {
    for (const listener of [...(listeners.get(scope) ?? [])]) listener();
  };
  const patch = (scope: string, next: Partial<ScopeActivity>): void => {
    const current = states.get(scope) ?? IDLE;
    const merged = { ...current, ...next };
    if (
      merged.refreshing === current.refreshing &&
      merged.retryAfterMs === current.retryAfterMs &&
      merged.failure === current.failure
    )
      return;
    states.set(scope, merged);
    publish(scope);
  };
  return {
    get: (scope: string): ScopeActivity => states.get(scope) ?? IDLE,
    begin(scopes: readonly string[]): void {
      for (const scope of scopes) patch(scope, { refreshing: true });
    },
    end(scopes: readonly string[]): void {
      for (const scope of scopes) patch(scope, { refreshing: false });
    },
    retry(scope: string, retryAfterMs: number | null): void {
      patch(scope, { retryAfterMs });
    },
    fail(scope: string, failure: ScopeFailure | null): void {
      patch(scope, { failure });
    },
    succeeded(scope: string): void {
      patch(scope, { retryAfterMs: null, failure: null });
    },
    forget(scope: string): void {
      states.delete(scope);
      publish(scope);
    },
    subscribe(scope: string, listener: () => void): () => void {
      const set = listeners.get(scope) ?? new Set<() => void>();
      set.add(listener);
      listeners.set(scope, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(scope);
      };
    },
  };
}
