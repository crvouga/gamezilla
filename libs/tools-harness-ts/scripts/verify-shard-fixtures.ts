import type { VerifyTask } from './verify-shards';

export function task(
  id: string,
  seconds = 1,
  dependencies: string[] = []
): VerifyTask {
  return {
    taskId: id,
    hash: '0123456789abcdef',
    hit: false,
    source: null,
    command: 'bun test',
    directory: 'pkgs/example',
    seconds,
    durationSource: 'history',
    dependencies,
  };
}
