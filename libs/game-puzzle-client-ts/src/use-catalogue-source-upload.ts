import { CATALOGUE_SOURCE_CONTENT_TYPE } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { uploadCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import { useMutationOutcome } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import {
  useSyncEngine,
  useSyncEngineInstance,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { createMemo, createSignal, onCleanup } from 'solid-js';
import type { CatalogueSourceUpload } from './catalogue-load-client';
import { catalogueSourceStream } from './catalogue-source-stream';
import { settledSourceUpload } from './settled-source-upload';

const SERVER_WORKING_PROGRESS = 0.99;

type UploadFacts = {
  readonly staging: boolean;
  readonly sending: boolean;
  readonly size: number;
  readonly outcome: ReturnType<ReturnType<typeof useMutationOutcome>>;
};

function uploadView(facts: UploadFacts): CatalogueSourceUpload | null {
  const { outcome, size } = facts;
  if (facts.staging)
    return { progress: 0, sentBytes: 0, totalBytes: size, stoppable: true };
  if (!facts.sending || outcome === undefined || outcome === null) return null;
  if (outcome.phase === 'queued') {
    const sent = outcome.upload?.sentBytes ?? 0;
    const total = outcome.upload?.totalBytes ?? 0;
    return {
      progress:
        total === 0 ? 0 : Math.min(sent / total, SERVER_WORKING_PROGRESS),
      sentBytes: sent,
      totalBytes: total,
      stoppable: false,
    };
  }
  if (outcome.phase === 'accepted' || outcome.phase === 'retrying')
    return {
      progress: SERVER_WORKING_PROGRESS,
      sentBytes: size,
      totalBytes: size,
      stoppable: false,
    };
  return null;
}

export function useCatalogueSourceUpload(source: PuzzleCatalogueSource) {
  const connection = useSyncEngine();
  const engine = useSyncEngineInstance();
  const mutations = useMutationClient();
  const operation = useMutationOutcome(uploadCatalogueSource);
  const [file, setFile] = createSignal<File | null>(null);
  const [staging, setStaging] = createSignal(false);
  const [sending, setSending] = createSignal(false);
  let controller: AbortController | undefined;
  const upload = createMemo(() =>
    uploadView({
      staging: staging(),
      sending: sending(),
      size: file()?.size ?? 0,
      outcome: operation(),
    })
  );
  const uploading = createMemo(() => upload() !== null);
  usePendingOperation(uploading, () => controller?.abort());
  onCleanup(() => controller?.abort());
  const save = async (): Promise<void> => {
    if (!connection.status().online)
      throw new Error(`A connection is needed to save a ${source.name}.`);
    const selected = file();
    if (selected === null) throw new Error(`Choose a ${source.name} first.`);
    if (uploading()) return;
    controller = new AbortController();
    const { signal } = controller;
    setStaging(true);
    try {
      const staged = await engine.blobs.put(
        catalogueSourceStream(selected, source, signal),
        { contentType: CATALOGUE_SOURCE_CONTENT_TYPE }
      );
      setSending(true);
      setStaging(false);
      const submitted = await mutations.mutate(uploadCatalogueSource, {
        key: source.key,
        filename: selected.name,
        file: staged,
      });
      if (!submitted.ok)
        throw new Error(
          submitted.failures.map((failure) => failure.message).join(' ')
        );
      await settledSourceUpload(engine, submitted.mutationId, source.name);
      setFile(null);
    } catch (error) {
      if (signal.aborted)
        throw new Error(
          'Saving stopped. Any complete saved file remains available.'
        );
      throw error;
    } finally {
      setStaging(false);
      setSending(false);
    }
  };
  return {
    file,
    setFile,
    upload,
    save,
    abortUpload: () => controller?.abort(),
  };
}
