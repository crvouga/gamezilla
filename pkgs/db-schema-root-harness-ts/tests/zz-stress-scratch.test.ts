import { test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { runTlc } from '@pkgs/db-schema-root-harness-ts/tla-models';
import { resolveToolchain } from '@pkgs/db-schema-root-harness-ts/toolchain';
test('x', () => {
  const t = Date.now();
  const o = runTlc(resolveToolchain(), process.env.CFG ?? 'liveness');
  writeFileSync('/var/tmp/claude-1000/-home-chris-vouga--t3-worktrees-gamezilla-t3-e5b008bb-6181a094e743f244/14f50fe4-ac34-4b22-b5b1-a43ce623a851/scratchpad/stress-' + process.env.N + '.out', o.kind + '\n' + o.output);
  console.log('RESULT', process.env.CFG, process.env.N, o.kind, o.kind === 'violation' ? o.property : '', Math.round((Date.now() - t) / 1000) + 's');
}, 1_800_000);
