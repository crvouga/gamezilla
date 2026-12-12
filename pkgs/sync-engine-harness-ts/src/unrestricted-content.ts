import type { ContentRules } from '@pkgs/sync-engine-shared-ts/mutations-types';

export const UNRESTRICTED_CONTENT: ContentRules = {
  checkWrite: () => ({ allowed: true }),
};
