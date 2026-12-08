import { ACCOUNT_PRIVACY_SUB } from '@libs/account-privacy-shared-ts/sub';
import { CLIENT_CONFIG_SUB } from '@libs/app-config-shared-ts/sub';
import { AUTH_SUB } from '@libs/auth-shared-ts/sub';
import { BILLING_SUB } from '@libs/billing-shared-ts/sub';
import { FRIENDS_SUB } from '@libs/friends-shared-ts/sub';
import { PUZZLE_CATALOGUE_SUB } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load-sub';
import { createDeferredGamePuzzleSub } from '@libs/game-puzzle-shared-ts/sub';
import { createDeferredGameSessionSub } from '@libs/game-session-sub-shared-ts/sub';
import { NOTIFICATIONS_SUB } from '@libs/notifications-shared-ts/sub';
import { OBSERVATORY_SUB } from '@libs/observatory-shared-ts/sub';
import { PERMISSIONS_SUB } from '@libs/permissions-shared-ts/sub';
import { PROFILE_SUB } from '@libs/profile-shared-ts/sub';
import { SPACES_SUB } from '@libs/spaces-shared-ts/sub';
import type { SubManifest } from '@libs/sub-shared-ts/manifest';
import { SYNTHETIC_POPULATION_SUB } from '@libs/synthetic-population-shared-ts/sub';
import { mutationRegistry } from '@pkgs/sync-engine-shared-ts/mutations-registry';
import type {
  Mutation,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import { BOOT_PUZZLE_CONTENTS, loadBootGamePlugins } from './boot-game-plugins';

const MUTATION_SUBS: readonly SubManifest[] = [
  AUTH_SUB,
  ACCOUNT_PRIVACY_SUB,
  PROFILE_SUB,
  CLIENT_CONFIG_SUB,
  SPACES_SUB,
  FRIENDS_SUB,
  NOTIFICATIONS_SUB,
  createDeferredGamePuzzleSub({
    catalog: BOOT_PUZZLE_CONTENTS,
    ensureCatalog: () => loadBootGamePlugins().then(() => undefined),
  }),
  PUZZLE_CATALOGUE_SUB,
  createDeferredGameSessionSub(() =>
    loadBootGamePlugins().then((loaded) => loaded.turnGames)
  ),
  BILLING_SUB,
  PERMISSIONS_SUB,
  SYNTHETIC_POPULATION_SUB,
  OBSERVATORY_SUB,
];

const mutationCache: { pending: Promise<MutationRegistry> | null } = {
  pending: null,
};

export function loadAppMutations(): Promise<MutationRegistry> {
  mutationCache.pending ??= Promise.all(
    MUTATION_SUBS.map((sub) => sub.mutations())
  ).then((groups) => {
    const all: Mutation<unknown>[] = [];
    for (const group of groups) all.push(...group);
    return mutationRegistry(all);
  });
  return mutationCache.pending;
}
