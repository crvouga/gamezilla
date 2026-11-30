import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';
export type SyncClock = Clock;
export type SyncRandom = { readonly random: Random };
