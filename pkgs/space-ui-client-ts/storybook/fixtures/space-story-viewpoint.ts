import type { SpaceViewerCan } from '../../src/space-types';

export type SpaceStoryViewpoint = 'host' | 'guest';

export function spaceStoryCan(viewpoint: SpaceStoryViewpoint): SpaceViewerCan {
  const leads = viewpoint === 'host';
  return { chooseGame: leads, setUpGame: leads, managePeople: leads };
}
