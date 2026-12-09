import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { puzzleLink } from '@libs/game-puzzle-shared-ts/puzzle-link';
import { useClipboard } from '@pkgs/device-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import type { Accessor } from 'solid-js';
import type { PuzzleShareModel } from './puzzle-play-screen-model';

function shareOrigin(origin: string | undefined): string | null {
  return typeof origin === 'string' && origin.startsWith('http')
    ? origin
    : null;
}

export function usePuzzleShare(
  puzzleId: Accessor<string | null>
): Accessor<PuzzleShareModel | null> {
  const { t } = useLingui();
  const env = useOptionalClientEnv();
  const clipboard = useClipboard();
  const toast = useToast();
  const shareLink = env?.shareLink;
  const send = (id: string): Promise<void> =>
    shareLink
      ? shareLink(puzzleLink(null, id))
      : clipboard.writeText(puzzleLink(shareOrigin(env?.origin()), id));
  const attempt = (id: string, onFailure: () => void): void => {
    void send(id).then(() => {
      if (!shareLink) toast.success(t`Puzzle link copied`);
    }, onFailure);
  };
  const failure = (retry?: () => void) => (): void => {
    toast.error(
      shareLink ? t`Couldn't share the link` : t`Couldn't copy the link`,
      retry === undefined ? undefined : { retry: { onClick: retry } }
    );
  };
  const share = (id: string): void =>
    attempt(
      id,
      failure(() => attempt(id, failure()))
    );
  return () => {
    const id = puzzleId();
    return id === null || id.length === 0 ? null : { onShare: () => share(id) };
  };
}
