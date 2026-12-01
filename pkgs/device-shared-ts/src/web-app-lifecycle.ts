import type {
  AppLifecycle,
  AppLifecycleEvent,
} from '@pkgs/sync-engine-shared-ts/app-lifecycle';

export type WebDocumentLike = {
  readonly visibilityState: 'visible' | 'hidden' | string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
};

export type WebWindowLike = {
  readonly navigator?: { readonly onLine?: boolean } | undefined;
  addEventListener(type: 'online' | 'offline', listener: () => void): void;
};

export function createWebAppLifecycle(target: {
  readonly document: WebDocumentLike;
  readonly window: WebWindowLike;
}): AppLifecycle {
  const listeners = new Set<(event: AppLifecycleEvent) => void>();
  const visibleNow = (): boolean =>
    target.document.visibilityState !== 'hidden';
  const onLineNow = (): boolean => target.window.navigator?.onLine !== false;
  let foregrounded = visibleNow();
  let online = onLineNow();

  const emit = (event: AppLifecycleEvent): void => {
    for (const listener of [...listeners]) listener(event);
  };

  const reconcileForeground = (): boolean => {
    const next = visibleNow();
    if (next !== foregrounded) {
      foregrounded = next;
      emit(next ? 'foreground' : 'background');
    }
    return foregrounded;
  };
  const reconcileOnline = (): boolean => {
    const next = onLineNow();
    if (next !== online) {
      online = next;
      emit(next ? 'online' : 'offline');
    }
    return online;
  };

  target.document.addEventListener('visibilitychange', reconcileForeground);
  target.window.addEventListener('online', reconcileOnline);
  target.window.addEventListener('offline', reconcileOnline);

  return {
    isForeground: reconcileForeground,
    isOnline: reconcileOnline,
    subscribe: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

export function onAppResume(
  lifecycle: AppLifecycle,
  onResume: () => void
): () => void {
  return lifecycle.subscribe((event) => {
    if (event === 'foreground') onResume();
  });
}
