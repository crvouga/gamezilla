import {
  deferredComponent,
  deferredModule,
} from '@pkgs/async-root-client-ts/deferred-component';
import { type Accessor, createSignal, onSettled } from 'solid-js';

export {
  hasSpaceCardFacts,
  type SpaceCardDetailsData,
  type SpaceCardQuickActions,
} from './space-card-types';

const SPACE_CARD_ACTIONS = deferredModule(() => import('./space-card-actions'));
const loadSpaceCardActions = SPACE_CARD_ACTIONS.load;

export const preloadSpaceCards = SPACE_CARD_ACTIONS.load;

export function useSpaceCardsComplete(): Accessor<boolean> {
  const [complete, setComplete] = createSignal(
    SPACE_CARD_ACTIONS.peek() !== undefined
  );
  onSettled(() => {
    const settled = (): void => {
      setComplete(true);
    };
    SPACE_CARD_ACTIONS.load().then(settled, settled);
  });
  return complete;
}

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
