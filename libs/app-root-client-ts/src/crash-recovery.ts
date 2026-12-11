import { isDeferredDownloadError } from '@pkgs/async-root-shared-ts/deferred';

export function crashRecovery(error: Error): 'reload' | 'retry' {
  return isDeferredDownloadError(error) ? 'reload' : 'retry';
}
