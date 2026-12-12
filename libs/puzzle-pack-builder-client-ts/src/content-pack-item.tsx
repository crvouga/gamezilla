import { workingContentDraft } from '@libs/game-puzzle-shared-ts/content-library';
import { useContentText } from '@libs/moderation-client-ts/use-content-text';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  type ContentGame,
  useContentGame,
} from '@libs/puzzle-draft-client-ts/game-context';
import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { ContentPackItemRow } from './content-pack-editor-view';

function openPackItem(
  game: ContentGame,
  id: string,
  allowed: boolean,
  revisionId: string | undefined
): void {
  if (allowed) {
    game.open({ kind: 'builder', documentId: id });
    return;
  }
  if (revisionId !== undefined)
    game.open({ kind: 'edition', revisionId, packRevisionId: null });
}

export function ContentPackItem(props: {
  id: string;
  position: number;
  first: boolean;
  last: boolean;
  disabled: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const game = useContentGame();
  const data = useContentLibraryState();
  const text = useContentText();
  const document = () =>
    data.content().documents.find((entry) => entry.id === props.id);
  const draft = () => workingContentDraft(data.content(), props.id);
  const revision = () =>
    data
      .content()
      .revisions.find(
        (entry) => entry.id === document()?.published_revision_id
      );
  const title = () => {
    const kept = draft() ?? revision();
    if (kept === undefined) return t`Unavailable puzzle`;
    return text.title(kept) || t`Untitled draft`;
  };
  const decision = useDecision(PERMISSION.puzzlesEditContent, () => ({
    puzzleOwnerId: document()?.owner_id ?? '',
  }));
  const open = (): void =>
    openPackItem(game, props.id, decision().allowed, revision()?.id);
  return (
    <ContentPackItemRow
      id={props.id}
      position={props.position}
      title={title()}
      status={document()?.status === 'published' ? 'published' : 'draft'}
      caption={
        draft()?.validation_status === 'invalid' ? t`Needs corrections` : ''
      }
      first={props.first}
      last={props.last}
      disabled={props.disabled}
      open={
        decision().allowed ? 'edit' : revision() === undefined ? null : 'view'
      }
      onOpen={open}
      onUp={() => props.onUp()}
      onDown={() => props.onDown()}
      onRemove={() => props.onRemove()}
    />
  );
}
