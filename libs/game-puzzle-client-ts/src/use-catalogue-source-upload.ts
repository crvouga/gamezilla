import { CATALOGUE_SOURCE_CONTENT_TYPE } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { uploadCatalogueSource } from '@libs/game-puzzle-catalogue-shared-ts/catalogue-source-contracts';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import {
  useSyncEngine,
  useSyncEngineInstance,
} from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import type { CatalogueSourceUpload } from './catalogue-load-client';
import { catalogueSourceStream } from './catalogue-source-stream';
import {
  type SourceUploadOutcome,
  savingStopped,
  settledSourceUpload,
} from './settled-source-upload';

const SERVER_WORKING_PROGRESS = 0.99;

type UploadFacts = {
  readonly staging: boolean;
  readonly sending: boolean;
  readonly size: number;
  readonly outcome: SourceUploadOutcome | null;
};

function queuedView(facts: UploadFacts): CatalogueSourceUpload {
  const upload =
    facts.outcome?.phase === 'queued' ? facts.outcome.upload : undefined;
  const total = upload?.totalBytes ?? facts.size;
  const sent = upload?.sentBytes ?? 0;
  return {
    progress: total === 0 ? 0 : Math.min(sent / total, SERVER_WORKING_PROGRESS),
    sentBytes: sent,
    totalBytes: total,
    stoppable: true,
  };
}

function uploadView(facts: UploadFacts): CatalogueSourceUpload | null {
  if (facts.staging) return { ...queuedView(facts), progress: 0 };
  if (!facts.sending) return null;
  const phase = facts.outcome?.phase ?? 'queued';
  if (phase === 'queued') return queuedView(facts);
  if (phase === 'accepted' || phase === 'retrying')
    return {
      progress: SERVER_WORKING_PROGRESS,
      sentBytes: facts.size,
      totalBytes: facts.size,
      stoppable: false,
    };
  return null;
}

/** Ends a save under way when the connection drops, saying why. */
function abortOnCutOff(input: {
  readonly online: () => boolean;
  readonly uploading: () => boolean;
  readonly name: string;
  readonly abort: (reason: Error) => void;
}): void {
  createEffect(
    () => !input.online() && input.uploading(),
    (cutOff) => {
      if (cutOff)
        input.abort(
          new Error(
            `The ${input.name} could not finish saving without a connection.`
          )
        );
    }
  );
}

type SourceUploadPhases = {
  readonly setStaging: (staging: boolean) => void;
  readonly setSending: (sending: boolean) => void;
  readonly setOutcome: (outcome: SourceUploadOutcome | null) => void;
};

/** Stages the chosen file, submits it, and waits for the server's verdict. */
async function sendSourceFile(
  input: {
    readonly connection: ReturnType<typeof useSyncEngine>;
    readonly engine: ReturnType<typeof useSyncEngineInstance>;
    readonly mutations: ReturnType<typeof useMutationClient>;
    readonly source: PuzzleCatalogueSource;
    readonly file: File;
    readonly signal: AbortSignal;
  },
  phases: SourceUploadPhases
): Promise<void> {
  const { connection, engine, mutations, source, file, signal } = input;
  phases.setStaging(true);
  const staged = await engine.blobs.put(
    catalogueSourceStream(file, source, signal),
    { contentType: CATALOGUE_SOURCE_CONTENT_TYPE }
  );
  phases.setSending(true);
  phases.setStaging(false);
  const submitted = await mutations.mutate(uploadCatalogueSource, {
    key: source.key,
    filename: file.name,
    file: staged,
  });
  if (!submitted.ok)
    throw new Error(
      submitted.failures.map((failure) => failure.message).join(' ')
    );
  await settledSourceUpload(engine, submitted.mutationId, source.name, {
    signal,
    onOutcome: phases.setOutcome,
  });
  await connection.refreshQueries();
}

export function useCatalogueSourceUpload(source: PuzzleCatalogueSource) {
  const connection = useSyncEngine();
  const engine = useSyncEngineInstance();
  const mutations = useMutationClient();
  const [file, setFile] = createSignal<File | null>(null);
  const [staging, setStaging] = createSignal(false);
  const [sending, setSending] = createSignal(false);
  const [outcome, setOutcome] = createSignal<SourceUploadOutcome | null>(null);
  let controller: AbortController | undefined;
  const upload = createMemo(() =>
    uploadView({
      staging: staging(),
      sending: sending(),
      size: file()?.size ?? 0,
      outcome: outcome(),
    })
  );
  const uploading = createMemo(() => upload() !== null);
  const blocking = createMemo(() => uploading() && connection.status().online);
  usePendingOperation(blocking, () => controller?.abort());
  abortOnCutOff({
    online: () => connection.status().online,
    uploading,
    name: source.name,
    abort: (reason) => controller?.abort(reason),
  });
  onCleanup(() => controller?.abort());
  const save = async (): Promise<void> => {
    if (!connection.status().online)
      throw new Error(`A connection is needed to save a ${source.name}.`);
    const selected = file();
    if (selected === null) throw new Error(`Choose a ${source.name} first.`);
    if (uploading()) return;
    controller = new AbortController();
    const { signal } = controller;
    try {
      await sendSourceFile(
        { connection, engine, mutations, source, file: selected, signal },
        { setStaging, setSending, setOutcome }
      );
      setFile(null);
    } catch (error) {
      if (signal.aborted) throw savingStopped(signal);
      throw error;
    } finally {
      setStaging(false);
      setSending(false);
      setOutcome(null);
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
