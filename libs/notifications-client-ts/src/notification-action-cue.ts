import type { NotificationAction } from '@libs/notifications-shared-ts/notification-action';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { isUiCue } from '@pkgs/ui-root-client-ts/theme-context';

export function notificationActionCue(
  action: Pick<NotificationAction, 'soundKey'> | undefined
): UiCue | undefined {
  const named = action?.soundKey;
  return isUiCue(named) ? named : undefined;
}
