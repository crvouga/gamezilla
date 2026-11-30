import { InboxRefusal } from '@libs/notifications-shared-ts/notifications-actions';
import { isHttpAbortError } from '@pkgs/http-client-shared-ts/errors';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';

export type InboxChoiceFailure = 'connection-missing' | 'refused' | 'failed';

export function inboxChoiceFailure(
  error: unknown,
  online: boolean
): InboxChoiceFailure {
  if (error instanceof InboxRefusal) return 'refused';
  if (error instanceof HttpNetworkError || isHttpAbortError(error)) {
    return 'connection-missing';
  }
  return online ? 'failed' : 'connection-missing';
}
