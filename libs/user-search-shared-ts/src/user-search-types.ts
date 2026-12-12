import type { UserWritten } from '@libs/moderation-shared-ts/user-written';

export type UserSearchResult = {
  readonly userId: string;
  readonly username: UserWritten<'username'>;
  readonly avatarConfig: string | null;
};

export const USER_SEARCH_MAX_RESULTS = 20;

export const USER_SEARCH_DEBOUNCE_MS = 300;
export const USER_SEARCH_RATE_LIMIT = 30;
export const USER_SEARCH_RATE_WINDOW_MS = 60 * 1000;
