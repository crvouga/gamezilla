import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { resolveEffectivePuzzleRating } from '@libs/game-puzzle-shared-ts/feed-config';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { type Accessor, createMemo } from 'solid-js';
import { usePuzzleFeedState } from './puzzle-feed-context';
import { usePuzzleGame } from './puzzle-game-context';
import type {
  PuzzleFeedSettingsModel,
  PuzzleFeedSettingsStatus,
} from './puzzle-play-screen-model';
import { usePuzzleFeedConfig } from './use-puzzle-feed-config';
import { usePuzzleFeedPoolStats } from './use-puzzle-feed-pool-stats';
import { usePuzzleProfileRatings } from './use-puzzle-profile-ratings';

export function usePuzzleFeedSettings(): Accessor<PuzzleFeedSettingsModel> {
  const myId = useMyId();
  const { profileRating, isLoading: profileLoading } =
    usePuzzleProfileRatings(myId);
  const [saved, setSaved] = usePuzzleFeedConfig();
  const feed = usePuzzleFeedState();
  const { client } = usePuzzleGame();
  const customize = useDecision(PERMISSION.puzzlesCustomizeFeed);
  const denial = useDeniedView({
    get decision() {
      return customize();
    },
    testId: Handles.chessPuzzleFeedLocked,
  });
  const pool = usePuzzleFeedPoolStats(saved);
  const poolSettled = createMemo<boolean>(
    (was) => was === true || !pool.isLoading()
  );
  const status = (): PuzzleFeedSettingsStatus => {
    if (!customize().allowed) return 'locked';
    return feed.configReady() && !profileLoading() && poolSettled()
      ? 'ready'
      : 'loading';
  };
  return createMemo<PuzzleFeedSettingsModel>(() => ({
    status: status(),
    denial: denial(),
    config: saved(),
    target: resolveEffectivePuzzleRating({
      config: saved(),
      profileRating: profileRating(),
    }),
    profileRating: profileRating(),
    matched: pool.matched(),
    total: pool.total(),
    themes: client.themes ?? null,
    onChange: (patch) => setSaved((before) => ({ ...before, ...patch })),
  }));
}
