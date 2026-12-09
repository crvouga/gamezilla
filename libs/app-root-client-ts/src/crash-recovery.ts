import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import { isDeferredDownloadError } from '@pkgs/async-root-shared-ts/deferred';

const DEFERRED_RELOAD_KEY = technicalKey('deferred-module-reload', ':');

export function crashRecovery(error: Error): 'reload' | 'retry' {
  return isDeferredDownloadError(error) ? 'reload' : 'retry';
}

export function clearDeferredModuleRecovery(storage: () => Storage): void {
  try {
    storage().removeItem(DEFERRED_RELOAD_KEY);
  } catch {
    return;
  }
}

function recoveryAttemptToken(
  document: Document,
  build: string | undefined
): string {
  const version = build !== undefined && build.length > 0 ? build : 'attempted';
  const path = document.defaultView?.location?.pathname ?? '';
  return path.length > 0 ? `${version}:${path}` : version;
}

export function installDeferredModuleRecovery(options: {
  readonly document: Document;
  readonly storage: () => Storage;
  readonly reload: () => void;
  readonly build?: string | undefined;
}): () => void {
  const recover = (event: Event): void => {
    if (!(event instanceof CustomEvent)) return;
    const error: unknown = event.detail;
    if (!(error instanceof Error) || crashRecovery(error) !== 'reload') return;
    if (options.document.defaultView?.navigator.onLine === false) return;
    const token = recoveryAttemptToken(options.document, options.build);
    try {
      const storage = options.storage();
      if (storage.getItem(DEFERRED_RELOAD_KEY) === token) return;
      storage.setItem(DEFERRED_RELOAD_KEY, token);
    } catch {
      return;
    }
    event.preventDefault();
    options.reload();
  };
  options.document.addEventListener('product-crash', recover);
  return () => options.document.removeEventListener('product-crash', recover);
}
