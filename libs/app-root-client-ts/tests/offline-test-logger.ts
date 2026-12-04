import { createLogger, type Logger } from '@pkgs/logger-shared-ts/logger';

export const silentOfflineLogger: Logger = createLogger({
  name: 'offline-network',
  level: 'silent',
  now: () => 0,
});
