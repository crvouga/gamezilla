import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { NotificationPolicy } from '@pkgs/harness-root-shared-ts/notification-policy';
import type { ProductHarness } from './harness';

export const setNotificationPolicy = defineAction({
  name: 'setNotificationPolicy',
  pool: false,
  act: (s: ProductHarness, policy: NotificationPolicy) => {
    s.harness.notifications.setPolicy(policy);
  },
});
