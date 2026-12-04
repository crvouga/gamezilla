import { KvImplWeb } from '@pkgs/kv-web-client-ts/impl-kv-web';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { lazySingleton } from './lazy-singleton';
import {
  createOfflineNetworkController,
  type OfflineNetworkController,
} from './offline-network-controller';

export const wallOfflineNetworkController: () => OfflineNetworkController =
  lazySingleton(() =>
    createOfflineNetworkController(new KvImplWeb(), createNoopLogger())
  );
