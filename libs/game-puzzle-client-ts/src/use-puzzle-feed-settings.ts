import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { PuzzleFeedConfig } from '@libs/game-puzzle-shared-ts/feed-config';
import {
  encodePuzzleFeedConfig,
  puzzleFeedConfigFingerprint,
  resolveEffectivePuzzleRating,
} from '@libs/game-puzzle-shared-ts/feed-config';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useDeniedView } from '@libs/puzzle-draft-client-ts/use-denied-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { type Accessor, createMemo, createSignal, untrack } from 'solid-js';
import { usePuzzleFeedState } from './puzzle-feed-context';
import { usePuzzleGame } from './puzzle-game-context';
import type {
  PuzzleFeedSettingsModel,
  PuzzleFeedSettingsStatus,
} from './puzzle-play-screen-model';
import { usePuzzleFeedConfig } from './use-puzzle-feed-config';
import { usePuzzleFeedPoolStats } from './use-puzzle-feed-pool-stats';
import { usePuzzleProfileRatings } from './use-puzzle-profile-ratings';

function createFeedSettingsDraft(args: {
  readonly saved: Accessor<PuzzleFeedConfig>;
  readonly editing: Accessor<boolean>;
  readonly ready: Accessor<boolean>;
}): {
  readonly draft: Accessor<PuzzleFeedConfig>;
  readonly editDraft: (patch: Partial<PuzzleFeedConfig>) => void;
  readonly entered: Accessor<string | null>;
} {
  type Copy = {
    readonly config: PuzzleFeedConfig;
    readonly entered: string | null;
    readonly edited: boolean;
  };
  const [copy, setCopy] = createSignal<Copy>((before) => {
    const editing = args.editing();
    args.ready();
    if (!editing)
      return {
        config: before?.config ?? untrack(args.saved),
        entered: null,
        edited: false,
      };
    if (before?.edited === true) return before;
    const saved = untrack(args.saved);
    return {
      config: saved,
      entered: puzzleFeedConfigFingerprint(saved),
      edited: false,
    };
  });
  return {
    draft: createMemo(() => copy().config),
    editDraft: (patch) =>
      setCopy((before) => ({
        ...before,
        config: { ...before.config, ...patch },
        edited: true,
      })),
    entered: createMemo(() => copy().entered),
  };
}

export function usePuzzleFeedSettings(args: {
  readonly editing: Accessor<boolean>;
  readonly onApplied: () => void;
  readonly onClose: () => void;
}): Accessor<PuzzleFeedSettingsModel> {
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
  const { draft, editDraft, entered } = createFeedSettingsDraft({
    saved,
    editing: args.editing,
    ready: feed.configReady,
  });
  const pool = usePuzzleFeedPoolStats(draft);
  const poolSettled = createMemo<boolean>(
    (was) => was === true || !pool.isLoading()
  );
  const targetOf = (config: PuzzleFeedConfig): number =>
    resolveEffectivePuzzleRating({ config, profileRating: profileRating() });
  const status = (): PuzzleFeedSettingsStatus => {
    if (!customize().allowed) return 'locked';
    return feed.configReady() && !profileLoading() && poolSettled()
      ? 'ready'
      : 'loading';
  };
  const onDone = (): void => {
    const next = draft();
    const refit = entered() !== puzzleFeedConfigFingerprint(next);
    if (encodePuzzleFeedConfig(saved()) !== encodePuzzleFeedConfig(next))
      setSaved(next);
    if (entered() !== null && refit) args.onApplied();
    args.onClose();
  };
  return createMemo<PuzzleFeedSettingsModel>(() => ({
    status: status(),
    denial: denial(),
    saved: saved(),
    savedReady: feed.configReady(),
    savedTarget: targetOf(saved()),
    draft: draft(),
    draftTarget: targetOf(draft()),
    profileRating: profileRating(),
    matched: pool.matched(),
    total: pool.total(),
    themes: client.themes ?? null,
    onChange: editDraft,
    onDone,
  }));
}
