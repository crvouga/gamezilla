import { defineSubServer } from '@libs/sub-shared-ts/server';
import { performActionExecutor } from './perform-action-executor';

export const NOTIFICATIONS_SERVER = defineSubServer({
  name: 'notifications',
  mutationExecutors: [performActionExecutor()],
});
