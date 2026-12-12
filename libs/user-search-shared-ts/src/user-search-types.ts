import type { Written } from '@pkgs/moderation-shared-ts/written';

export type UserSearchResult = {
  readonly userId: string;
  readonly username: Written<'username'>;
  readonly avatarConfig: string | null;
};

export const USER_SEARCH_MAX_RESULTS = 20;

export const USER_SEARCH_DEBOUNCE_MS = 300;
export const USER_SEARCH_RATE_LIMIT = 30;
export const USER_SEARCH_RATE_WINDOW_MS = 60 * 1000;
