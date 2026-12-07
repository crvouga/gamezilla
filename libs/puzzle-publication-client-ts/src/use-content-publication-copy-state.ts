import { useContentLibraryState } from '@libs/puzzle-draft-client-ts/library-context';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import { contentPublicationCopyState } from './content-publication-copy-state';
import type { ContentPublicationProps } from './use-content-publication';

export function useContentPublicationCopyState(props: ContentPublicationProps) {
  const library = useContentLibraryState();
  const engine = useSyncEngine();
  const feedback = useMutationFeedback('publishPuzzleContent', () => ({
    documentId: props.document.id,
    draftId: props.writer.draftId(),
  }));
  return () =>
    contentPublicationCopyState({
      document: props.document,
      draftId: props.writer.draftId(),
      dirty: props.writer.dirty(),
      feedback: library.isLoading() ? undefined : feedback(),
      revisions: library.content().revisions,
      online: engine.status().online,
    });
}
