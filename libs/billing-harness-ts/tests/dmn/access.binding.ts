import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { accessApplicationLayer } from '@libs/permissions-harness-ts/application';
import { accessClientLayer } from '@libs/permissions-harness-ts/client-layers';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  queryGuardOperation,
  routeGuardOperation,
} from '@libs/permissions-shared-ts/server';
import { accessServerLayer } from '@libs/permissions-shared-ts/server-layers';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import {
  BILLING_ROUTE_TABLES,
  openBillingPortal,
  seedBillingCustomer,
  subscribe,
} from './billing-routes';

bindDecisions({
  spec: 'access',
  layers: {
    'application decision': accessApplicationLayer(),
    'server enforcement': accessServerLayer({
      tables: BILLING_ROUTE_TABLES,
      seed: seedBillingCustomer,
      routes: {
        subscribe,
        'use the billing portal': openBillingPortal,
        'get notifications': routeGuardOperation(
          PERMISSION.notificationsReceive
        ),
        'wait for a match': routeGuardOperation(PERMISSION.matchmakingUse),
        'see their matchmaking wait': queryGuardOperation(
          PERMISSION.matchmakingView
        ),
        'stop waiting for a match': routeGuardOperation(
          PERMISSION.matchmakingStop
        ),
        'change their matchmaking range': routeGuardOperation(
          PERMISSION.matchmakingChangeRange
        ),
        'use people search': queryGuardOperation(PERMISSION.peopleSearch),
      },
      ungoverned: {
        'see the billing plans':
          'no server boundary: the plans are app data, not served',
      },
    }),
    'client gating': accessClientLayer({ tables: BILLING_TABLES }),
  },
});
