import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';

export const LOCAL_WRITE_CAPTURE = deferredModule(
  () => import('@pkgs/sync-engine-shared-ts/write-capture')
);
