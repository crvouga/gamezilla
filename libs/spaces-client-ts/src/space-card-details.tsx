import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';

export {
  hasSpaceCardFacts,
  type SpaceCardDetailsData,
  type SpaceCardQuickActions,
} from './space-card-types';

const loadSpaceCardActions = () => import('./space-card-actions');

export const DeferredSpaceCardFacts = deferredComponent(
  loadSpaceCardActions,
  'SpaceCardFacts',
  { fallback: () => null }
);

export const DeferredSpaceCardActionsBar = deferredComponent(
  loadSpaceCardActions,
  'SpaceCardActionsBar',
  { fallback: () => null }
);

export const DeferredSpaceCardActionsMenu = deferredComponent(
  loadSpaceCardActions,
  'SpaceCardActionsMenu',
  { fallback: () => null }
);
