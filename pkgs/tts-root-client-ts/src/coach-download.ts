import { coachRecordings } from '@pkgs/tts-root-shared-ts/coach-script';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';
import type { TtsClient } from './tts-client';

type OpenRecording = Awaited<ReturnType<TtsClient['preloadRecording']>>;
type Loader = Pick<TtsClient, 'preloadRecording'>;
export type CoachDownload = {
  readonly saved: number;
  readonly total: number;
  readonly busy: boolean;
};

async function scan(
  runtime: Loader,
  lines: Iterable<string>,
  { signal, localOnly }: { signal: AbortSignal; localOnly: boolean },
  update: (text: string, open: OpenRecording | null) => void
) {
  const remaining = [...lines].values();
  async function worker() {
    for (const text of remaining) {
      if (signal.aborted) return;
      const open = await runtime
        .preloadRecording({
          text,
          voice: DEFAULT_TTS_VOICE,
          format: 'mp3',
          signal,
          localOnly,
        })
        .catch(() => null);
      if (!signal.aborted) update(text, open);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
}

export function createCoachDownload(
  load: () => Promise<Loader>,
  report: (progress: CoachDownload) => void
) {
  const lines = coachRecordings();
  const ready = new Map<string, OpenRecording>();
  let current: AbortController | undefined;
  function publish() {
    report({ saved: ready.size, total: lines.size, busy: !!current });
  }
  function update(text: string, open: OpenRecording | null) {
    if (!open) ready.delete(text);
    else
      ready.set(text, () =>
        open().catch((error: unknown) => {
          ready.delete(text);
          publish();
          throw error;
        })
      );
    publish();
  }
  async function refresh(online: boolean) {
    current?.abort();
    const controller = new AbortController();
    current = controller;
    const { signal } = controller;
    const runtime = await load().catch(() => null);
    if (signal.aborted) return;
    publish();
    if (runtime) {
      await scan(runtime, lines, { signal, localOnly: true }, update);
      if (online && !signal.aborted) {
        const missing = [...lines].filter((text) => !ready.has(text));
        await scan(runtime, missing, { signal, localOnly: false }, update);
      }
    }
    if (current === controller) {
      current = undefined;
      publish();
    }
  }
  return {
    ready,
    refresh,
    dispose() {
      current?.abort();
      current = undefined;
      ready.clear();
    },
  };
}
