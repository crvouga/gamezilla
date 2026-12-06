import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';

const DEFERRED_RELOAD_KEY = technicalKey('deferred-module-reload', ':');

export function crashRecovery(error: Error): 'reload' | 'retry' {
  return /^(?:Failed to fetch dynamically imported module\b|error loading dynamically imported module\b|Importing a module script failed\b|Unable to preload CSS for\b)/i.test(
    error.message
  )
    ? 'reload'
    : 'retry';
}

export function clearDeferredModuleRecovery(storage: () => Storage): void {
  try {
    storage().removeItem(DEFERRED_RELOAD_KEY);
  } catch {
    return;
  }
}

export function installDeferredModuleRecovery(options: {
  readonly document: Document;
  readonly storage: () => Storage;
  readonly reload: () => void;
}): () => void {
  const recover = (event: Event): void => {
    if (!(event instanceof CustomEvent)) return;
    const error: unknown = event.detail;
    if (!(error instanceof Error) || crashRecovery(error) !== 'reload') return;
    if (options.document.defaultView?.navigator.onLine === false) return;
    try {
      const storage = options.storage();
      if (storage.getItem(DEFERRED_RELOAD_KEY) !== null) return;
      storage.setItem(DEFERRED_RELOAD_KEY, 'attempted');
    } catch {
      return;
    }
    options.reload();
  };
  options.document.addEventListener('product-crash', recover);
  return () => options.document.removeEventListener('product-crash', recover);
}
