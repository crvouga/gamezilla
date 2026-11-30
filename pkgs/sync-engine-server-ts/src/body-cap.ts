import { PAYLOAD_TOO_LARGE } from '@pkgs/sync-engine-shared-ts/v2';
import { bodyLimit } from 'hono/body-limit';

export function syncBodyCap(maxBytes: number) {
  return bodyLimit({
    maxSize: maxBytes,
    onError: (c) => c.json({ error: PAYLOAD_TOO_LARGE, maxBytes }, 413),
  });
}
