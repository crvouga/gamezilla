import {
  cancellationFeedbackArgsSchema,
  shareCancellationFeedbackMutation,
} from '@libs/billing-shared-ts/share-cancellation-feedback-mutation';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import { type Accessor, createMemo } from 'solid-js';

export function useFeedbackDelivery(subscriptionId: Accessor<string>) {
  const feedback = useMutationFeedback(
    shareCancellationFeedbackMutation.name,
    () => ({ subscriptionId: subscriptionId() })
  );
  const { rows, isLoading: choiceLoading } = createQuery(
    () => sql<{ args: string }>`
    SELECT args FROM sync_engine_mutations WHERE id = ${feedback()?.mutationId ?? ''}
  `
  );
  const rejectedAnswer = createMemo(() => {
    if (feedback()?.status !== 'rejected') return null;
    try {
      const value = cancellationFeedbackArgsSchema.safeParse(
        JSON.parse(rows()[0]?.args ?? 'null')
      );
      return value.success
        ? { reason: value.data.reason, comment: value.data.comment }
        : null;
    } catch {
      return null;
    }
  });
  const isLoading = () =>
    feedback() === undefined ||
    (feedback()?.status === 'rejected' && choiceLoading());
  return {
    status: () => feedback()?.status ?? null,
    rejectedAnswer,
    isLoading,
  };
}
