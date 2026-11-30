import '@pkgs/chess-board-root-client-ts/board-style-preload';
import type { BoardWorld } from '@pkgs/chess-board-root-harness-ts/board-world';
import { boardSystem } from '@pkgs/chess-board-root-harness-ts/chess-board';
import { setWorld } from '@pkgs/gherkin-shared-ts/registry';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';

const modules = new Bun.Glob('**/*.steps.ts').scanSync(import.meta.dir);
for (const file of [...modules].sort()) await import(`./${file}`);

setWorld<Run<BoardWorld>>({
  create: () => boardSystem.run({ seed: 424242 }),
  dispose: (w) => w[Symbol.asyncDispose](),
});
