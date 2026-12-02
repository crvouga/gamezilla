import type {
  MutationUploadResult,
  MutationUploadRow,
} from './mutation-upload-queue';

type PostBatch = (
  mutations: readonly MutationUploadRow[]
) => Promise<MutationUploadResult>;

export function interruptedOnFailure(
  post: PostBatch,
  failures: {
    readonly isOnline: () => boolean;
    readonly markInterrupted: (mutationIds: readonly string[]) => Promise<void>;
  }
): PostBatch {
  return async (rows) => {
    try {
      return await post(rows);
    } catch (error) {
      if (failures.isOnline())
        await failures.markInterrupted(rows.map((row) => row.id));
      throw error;
    }
  };
}
