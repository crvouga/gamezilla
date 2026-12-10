import {
  DEVICE_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { ANON_ID_HEADER } from '@libs/auth-shared-ts/session-middleware';
import {
  registerFeedbackContext,
  registerFeedbackCredentials,
} from '@pkgs/feedback-shared-ts/context';
import { createSecureStorageItem } from '@pkgs/secure-storage-root-client-ts/solid';
import { isUuid } from '@pkgs/uuid-shared-ts/uuid';
import { onCleanup } from 'solid-js';
import { useHasAuthSession } from './access-facts';
import { useCurrentAccountId } from './use-current-account-id';

export const BUG_REPORT_ACCOUNT_CONTEXT = 'account';

export function useBugReportAccount(): void {
  const hasSession = useHasAuthSession();
  const accountId = useCurrentAccountId();
  const token = createSecureStorageItem(SESSION_TOKEN_KEY);
  const device = createSecureStorageItem(DEVICE_ID_KEY);
  onCleanup(
    registerFeedbackContext({
      name: BUG_REPORT_ACCOUNT_CONTEXT,
      collect: () => (hasSession() ? { id: accountId() } : {}),
    })
  );
  onCleanup(
    registerFeedbackCredentials(() => {
      const bearer = token.value();
      const deviceId = device.value();
      return bearer && deviceId && isUuid(deviceId)
        ? { Authorization: `Bearer ${bearer}`, [ANON_ID_HEADER]: deviceId }
        : {};
    })
  );
}
