import { registerFeedbackContext } from '@pkgs/feedback-shared-ts/context';
import { onCleanup } from 'solid-js';
import { useHasAuthSession } from './access-facts';
import { useCurrentAccountId } from './use-current-account-id';

export const BUG_REPORT_ACCOUNT_CONTEXT = 'account';

export function useBugReportAccount(): void {
  const hasSession = useHasAuthSession();
  const accountId = useCurrentAccountId();
  onCleanup(
    registerFeedbackContext({
      name: BUG_REPORT_ACCOUNT_CONTEXT,
      collect: () => (hasSession() ? { id: accountId() } : {}),
    })
  );
}
