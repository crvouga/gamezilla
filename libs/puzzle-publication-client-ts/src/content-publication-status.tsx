import { useRefusedChanges } from '@libs/app-env-client-ts/refused-change-notice';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import type { ContentPublicationPending } from './content-publication-controls-view';
import { ContentRefusalNotice } from './content-publication-refusal';

function codeOf(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('code' in value))
    return null;
  return typeof value.code === 'string' ? value.code : null;
}

function firstIssueCodeOf(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('issues' in value))
    return null;
  const issues: unknown = value.issues;
  const first: unknown = Array.isArray(issues) ? issues[0] : null;
  return codeOf(first);
}

function firstIssueCode(meta: string | null): string | null {
  if (meta === null) return null;
  try {
    return firstIssueCodeOf(JSON.parse(meta));
  } catch {
    return null;
  }
}

export function useContentPublicationStatus(documentId: () => string): {
  readonly pending: () => ContentPublicationPending;
  readonly refusal: () => JSX.Element;
  readonly refused: () => boolean;
  readonly refusalIssue: () => string | null;
} {
  const engine = useSyncEngine();
  const feedback = useMutationFeedback('publishPuzzleContent', () => ({
    documentId: documentId(),
  }));
  const changes = useRefusedChanges((name) => name === 'publishPuzzleContent');
  const refusal = createMemo(() =>
    changes
      .refusals()
      .find((entry) => entry.mutationId === feedback()?.mutationId)
  );
  return {
    pending: () => {
      if (feedback()?.status !== 'pending') return null;
      return engine.status().online ? 'online' : 'offline';
    },
    refused: () => refusal() !== undefined,
    refusalIssue: () => firstIssueCode(refusal()?.meta ?? null),
    refusal: () => (
      <Show when={refusal()} keyed>
        {(entry) => (
          <ContentRefusalNotice
            refusal={entry}
            issue={firstIssueCode(entry.meta)}
            onDismiss={() => changes.dismiss(entry)}
          />
        )}
      </Show>
    ),
  };
}
