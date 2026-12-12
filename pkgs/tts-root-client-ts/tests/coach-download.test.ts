import { expect, test } from 'bun:test';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import {
  type CoachDownload,
  createCoachDownload,
} from '@pkgs/tts-root-client-ts/coach-download';
import { TtsClient } from '@pkgs/tts-root-client-ts/tts-client';
import { coachRecordings } from '@pkgs/tts-root-shared-ts/coach-script';

test('interrupted coach download reopens locally and repairs only missing cues on reconnect', async () => {
  const store = new ObjectStoreImplInMemory();
  const total = coachRecordings().size;
  const calls: string[] = [];
  let interrupted = true;
  function boot() {
    const client = new TtsClient({
      apiUrl: 'https://first-party.test',
      objectStore: store,
      fetch: async (url) => {
        calls.push(String(url));
        return new Response(interrupted && calls.length === 1 ? 'x' : 'audio', {
          headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': '5' },
        });
      },
    });
    const reports: CoachDownload[] = [];
    const download = createCoachDownload(
      async () => client,
      (value) => reports.push(value)
    );
    return { client, download, reports };
  }
  const first = boot();
  await first.download.refresh(true);
  expect(first.reports.at(-1)).toEqual({
    saved: total - 1,
    total,
    busy: false,
  });
  await first.client.audioCache.settled();
  first.download.dispose();
  first.client.dispose();
  const second = boot();
  await second.download.refresh(false);
  expect(second.download.ready.size).toBe(total - 1);
  for (const open of second.download.ready.values())
    expect((await open()).cached).toBe(true);
  expect(calls).toHaveLength(total);
  interrupted = false;
  await second.download.refresh(true);
  await second.download.refresh(true);
  expect(second.reports.at(-1)).toEqual({ saved: total, total, busy: false });
  expect(calls).toHaveLength(total + 1);
  expect(calls.at(-1)).toBe(calls[0]);
  await second.client.audioCache.settled();
  const [key] = second.client.audioCache.keys();
  if (!key) throw new Error('missing cached cue');
  await second.client.audioCache.store.delete(key);
  await second.download.refresh(false);
  expect(second.download.ready.size).toBe(total - 1);
  await second.download.refresh(true);
  expect(calls).toHaveLength(total + 2);
  expect(calls.at(-1)).toEndWith(key + '.mp3');
  second.download.dispose();
  second.client.dispose();
});
