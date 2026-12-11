import { LEAN_DIR } from './paths';
import { type Captured, leanEnv, runTool } from './tool-run';

export const ALLOWED_LEAN_AXIOMS: ReadonlySet<string> = new Set([
  'propext',
  'Classical.choice',
  'Quot.sound',
]);

export type LeanBuild = { readonly ok: boolean; readonly output: string };

export function buildLean(): LeanBuild {
  const result = runTool('lake', ['build'], { cwd: LEAN_DIR, env: leanEnv() });
  const problems = result.output
    .split('\n')
    .filter((line) => /\b(error|warning)\b/i.test(line));
  return {
    ok: result.status === 0 && problems.length === 0,
    output:
      result.status === null
        ? `lake did not run (${result.output}); run \`mise install\` at the repo root`
        : result.output,
  };
}

function runLeanFile(file: string, args: readonly string[] = []): Captured {
  return runTool('lake', ['env', 'lean', ...args, file], {
    cwd: LEAN_DIR,
    env: leanEnv(),
  });
}

const AXIOMS_LINE = /^'([^']+)' depends on axioms: \[([^\]]*)\]$/;
const NO_AXIOMS_LINE = /^'([^']+)' does not depend on any axioms$/;

export function parseLeanAxioms(
  output: string
): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, readonly string[]>();
  for (const raw of output.split('\n')) {
    const line = raw.trim();
    const listed = AXIOMS_LINE.exec(line);
    if (listed?.[1] !== undefined && listed[2] !== undefined) {
      found.set(
        listed[1],
        listed[2]
          .split(',')
          .map((axiom) => axiom.trim())
          .filter((axiom) => axiom.length > 0)
      );
      continue;
    }
    const none = NO_AXIOMS_LINE.exec(line);
    if (none?.[1] !== undefined) found.set(none[1], []);
  }
  return found;
}

export function leanAxioms(): ReadonlyMap<string, readonly string[]> {
  const result = runLeanFile('sessionproofs/axioms.lean');
  if (result.status !== 0) {
    throw new Error(`lean rejected the axiom probe:\n${result.output}`);
  }
  return parseLeanAxioms(result.output);
}

export function leanVectors(): unknown {
  const result = runLeanFile('sessionproofs/vectors.lean', ['--run']);
  if (result.status !== 0) {
    throw new Error(`lean vector generation failed:\n${result.output}`);
  }
  return JSON.parse(result.output);
}
