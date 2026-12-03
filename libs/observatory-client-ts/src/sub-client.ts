import {
  ADMINISTRATION_PATH,
  OBSERVATORY_PATH,
  ONLINE_NOW_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { defineSubClient } from '@libs/sub-client-ts/client';
import { lazy } from 'solid-js';

export const OBSERVATORY_CLIENT = defineSubClient({
  name: 'observatory',
  routes: [
    {
      path: ADMINISTRATION_PATH,
      component: lazy(async () => ({
        default: (await import('./admin-dashboard-screen'))
          .AdminDashboardScreen,
      })),
    },
    {
      path: OBSERVATORY_PATH,
      component: lazy(async () => ({
        default: (await import('./user-observatory-screen'))
          .UserObservatoryScreen,
      })),
    },
    {
      path: ONLINE_NOW_PATH,
      component: lazy(async () => ({
        default: (await import('./online-now-screen')).OnlineNowScreen,
      })),
    },
    {
      path: `${OBSERVATORY_PATH}/live/:sessionId`,
      component: lazy(async () => ({
        default: (await import('./live-watch-screen')).LiveWatchScreen,
      })),
    },
  ],
});
