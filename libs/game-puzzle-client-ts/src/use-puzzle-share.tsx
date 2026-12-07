import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { puzzleLink } from '@libs/game-puzzle-shared-ts/puzzle-link';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useClipboard } from '@pkgs/device-client-ts/solid';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, onCleanup, Show } from 'solid-js';
import type {
  PuzzleShareModel,
  PuzzleShareState,
} from './puzzle-play-screen-model';
import { PuzzleShareLabel } from './puzzle-share-label';

const COPIED_RESET_MS = 2000;

function appOrigin(): string | null {
  const location = globalThis.location;
  const origin = location?.origin;
  return typeof origin === 'string' && origin.startsWith('http')
    ? origin
    : null;
}

export function usePuzzleShare(
  puzzleId: Accessor<string | null>
): Accessor<PuzzleShareModel | null> {
  const clipboard = useClipboard();
  const shareLink = useOptionalClientEnv()?.shareLink;
  const timers = useTimers();
  const [state, setState] = createSignal<PuzzleShareState>('idle');
  let reset: unknown = null;
  const clearReset = (): void => {
    if (reset !== null) timers.clearTimeout(reset);
    reset = null;
  };
  onCleanup(clearReset);
  const share = (id: string): void => {
    clearReset();
    const action = shareLink
      ? shareLink(puzzleLink(null, id))
      : clipboard.writeText(puzzleLink(appOrigin(), id));
    void action.then(
      () => setState(shareLink ? 'idle' : 'copied'),
      () => setState('failed')
    );
    reset = timers.setTimeout(() => setState('idle'), COPIED_RESET_MS);
  };
  return () => {
    const id = puzzleId();
    return id === null || id.length === 0
      ? null
      : { state: state(), onShare: () => share(id) };
  };
}

/** How copying the link went, said for someone listening to the app. */
export function PuzzleShareAnnouncement(props: {
  readonly share: PuzzleShareModel | null;
}): JSX.Element {
  return (
    <VisuallyHidden role="status" aria-live="polite">
      <Show when={props.share !== null && props.share.state !== 'idle'}>
        <PuzzleShareLabel state={props.share?.state ?? 'idle'} />
      </Show>
    </VisuallyHidden>
  );
}
