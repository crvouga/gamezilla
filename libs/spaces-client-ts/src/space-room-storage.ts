import { SpaceDeviceCommand } from '@libs/spaces-shared-ts/space-device-control';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';

export async function createSpaceRoomStorage(
  kv: Kv,
  spaceId: string,
  clientId: string | undefined
): Promise<KeyValueClientRoomStorage> {
  const viewingId = clientId?.replace(/^away:/, '');
  const keys = keyValueRoomClientKeywords(spaceId, viewingId);
  const storage = new KeyValueClientRoomStorage(kv, keys.committed, keys.queue);
  if (viewingId === undefined || (await kv.get(keys.queue)) !== null)
    return storage;
  const legacyKeys = keyValueRoomClientKeywords(spaceId);
  const legacy = new KeyValueClientRoomStorage(
    kv,
    legacyKeys.committed,
    legacyKeys.queue
  );
  const pending = await legacy.loadQueued();
  await storage.saveQueued(
    pending.filter(
      ({ payload }) =>
        SpaceDeviceCommand.is(payload) && payload.payload.clientId === viewingId
    )
  );
  return storage;
}
