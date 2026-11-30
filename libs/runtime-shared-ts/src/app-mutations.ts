import type { MutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-types';

import { APP } from './app-subs';

export const loadAppMutations = (): Promise<MutationRegistry> =>
  APP.mutations();
