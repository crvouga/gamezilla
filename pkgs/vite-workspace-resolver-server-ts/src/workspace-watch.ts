import type { WatchOptions } from 'vite';

export function workspaceWatchOptions(): WatchOptions {
  return {
    useFsEvents: false,
    usePolling: false,
    followSymlinks: false,
    ignored: ['**/.cache/**', '**/.turbo/**', '**/.feedback/**', '**/dist/**'],
  };
}
