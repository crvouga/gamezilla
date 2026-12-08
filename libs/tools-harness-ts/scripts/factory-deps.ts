// @io-wall-ok clock random environment
import { basename, join } from 'node:path';
import {
  FACTORY_INSTRUCTIONS_PATH,
  factoryRoot,
  loadFactoryConfig,
} from './factory-config';
import type { FactoryDeps } from './factory-context';
import { loadInstructions, nodeFiles } from './factory-files';
import { ghGitHub } from './factory-gh';
import { shellGit } from './factory-git';
import type { WorkerProvenance } from './factory-provenance';
import { spawnRunner } from './factory-shell';

export type Machine = {
  readonly provenance: WorkerProvenance;
  readonly meteredEnvKeys: readonly string[];
  readonly home: string;
  readonly cwd: string;
  readonly log: (line: string) => void;
};

function worktreeRoot(root: string, home: string): string {
  const override = process.env['FACTORY_WORKTREE_ROOT'];
  if (override !== undefined && override !== '') return override;
  const data = process.env['XDG_DATA_HOME'] ?? join(home, '.local', 'share');
  return join(data, 'software-factory', basename(root));
}

export function realDeps(machine: Machine): FactoryDeps {
  const root = factoryRoot();
  const instructionsFile = join(root, FACTORY_INSTRUCTIONS_PATH);
  return {
    config: loadFactoryConfig(root),
    gh: ghGitHub(spawnRunner),
    git: shellGit(spawnRunner),
    shell: (command, cwd) => spawnRunner('bash', ['-c', command], { cwd }),
    files: nodeFiles,
    now: () => new Date(),
    id: () => crypto.randomUUID(),
    provenance: machine.provenance,
    meteredEnvKeys: machine.meteredEnvKeys,
    cwd: machine.cwd,
    worktreeRoot: worktreeRoot(root, machine.home),
    cli: `bun ${join(import.meta.dirname, 'factory.ts')}`,
    instructionsFile,
    instructions: loadInstructions(instructionsFile),
    log: machine.log,
  };
}
