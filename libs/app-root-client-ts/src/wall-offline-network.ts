// @io-wall-ok

import { KvImplWeb } from '@pkgs/kv-web-client-ts/impl-kv-web';
import {
  createOfflineNetworkController,
  type OfflineNetworkController,
} from './offline-network-controller';

let controller: OfflineNetworkController | null = null;

export function wallOfflineNetworkController(): OfflineNetworkController {
  return (controller ??= createOfflineNetworkController(new KvImplWeb()));
}
