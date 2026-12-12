import type { MemoryProbe } from '@pkgs/os-server-ts/memory-budget';

export const GIB = 1024 * 1024 * 1024;
export const SCOPE =
  '/user.slice/app.slice/app-t3code.slice/agents.slice/t3code-claude-1.scope';

export function probe(
  files: Readonly<Record<string, string>>,
  total: number,
  constrained = 0
): MemoryProbe {
  return {
    constrained: () => constrained,
    total: () => total,
    readFile: (path) => files[path],
  };
}

export const AGENT_FILES: Readonly<Record<string, string>> = {
  '/proc/self/cgroup': `0::${SCOPE}\n`,
  [`/sys/fs/cgroup${SCOPE}/memory.high`]: '17885253632\n',
  [`/sys/fs/cgroup${SCOPE}/memory.max`]: '19162771456\n',
  '/sys/fs/cgroup/user.slice/app.slice/app-t3code.slice/memory.high':
    '38654705664\n',
  '/sys/fs/cgroup/user.slice/app.slice/app-t3code.slice/memory.max':
    '42949672960\n',
  '/sys/fs/cgroup/user.slice/memory.high': 'max\n',
  '/sys/fs/cgroup/user.slice/memory.max': 'max\n',
};
