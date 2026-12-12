import { coachRecordings } from '@pkgs/tts-root-shared-ts/coach-script';
import { DEFAULT_TTS_VOICE } from '@pkgs/tts-root-shared-ts/tts-voice';
import type { TtsClient } from './tts-client';

type OpenRecording = Awaited<ReturnType<TtsClient['preloadRecording']>>;
export type CoachDownload = {
  readonly saved: number;
  readonly total: number;
  readonly busy: boolean;
};

export function createCoachDownload(
  load: () => Promise<Pick<TtsClient, 'preloadRecording'>>,
  report: (progress: CoachDownload) => void
) {
  const lines = coachRecordings();
  const ready = new Map<string, OpenRecording>();
  let current: AbortController | undefined;
  function publish() {
    report({ saved: ready.size, total: lines.size, busy: !!current });
  }

  function remember(text: string, open: OpenRecording) {
          ready.set(text, async () => {
            try {
              return await open();
            } catch (error) {
              ready.delete(text);
              publish();
              throw error;
            }
          });
  }

  async function scan(signal: AbortSignal, localOnly: boolean) {
    const runtime = await load();
    const remaining = lines.values();
    async function worker() {
      for (const text of remaining) {
        if (signal.aborted) return;
        if (!localOnly && ready.has(text)) continue;
        try {
          const open = await runtime.preloadRecording({
            text,
            voice: DEFAULT_TTS_VOICE,
            format: 'mp3',
            signal,
            localOnly,
          });
          if (signal.aborted) return;
          remember(text, open);
        } catch {
          if (signal.aborted) return;
          ready.delete(text);
        }
        publish();
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
  }

  async function refresh(online: boolean) {
    current?.abort();
    const controller = new AbortController();
    current = controller;
    await Promise.resolve();
    if (controller.signal.aborted) return;
    publish();
    try {
      // A stalled network request must never block discovery of saved cues.
      await scan(controller.signal, true);
      if (online && !controller.signal.aborted)
        await scan(controller.signal, false);
    } catch {
      // Optional player modules may be unavailable on a partial installation.
    } finally {
      if (current === controller) {
        current = undefined;
        publish();
      }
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
