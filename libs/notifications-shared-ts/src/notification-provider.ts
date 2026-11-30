import type { JSX } from '@solidjs/web';
import type { Notification } from './notification';
import type { NotificationCardActions } from './notification-action';

export interface NotificationProvider {
  readonly id: string;
  renderCard?(
    interaction: Notification,
    actions: NotificationCardActions
  ): JSX.Element | null;
  onCardPress?(
    interaction: Notification,
    actions: NotificationCardActions
  ): void;
}
