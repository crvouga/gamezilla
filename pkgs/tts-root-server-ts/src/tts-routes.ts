import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { ObjectStorePrefix } from '@pkgs/object-store-root-shared-ts/prefixes';
import { Hono } from 'hono';

export function createCoachAudioApp(blob: ObjectStore) {
  return new Hono().get('/tts/audio/:file', async (c) => {
    const file = c.req.param('file');
    if (!/^[0-9a-f]{32}\.mp3$/.test(file)) return c.notFound();
    const stored = await blob.get(
      `shared/${ObjectStorePrefix.ttsAudio}elevenlabs/${file}`
    );
    if (!stored) return c.notFound();
    return new Response(stored.body, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(stored.size),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      },
    });
  });
}
