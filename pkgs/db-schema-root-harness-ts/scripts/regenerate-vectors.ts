// @io-wall-ok
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildLean, runVectorGenerator } from '../src/lean-proofs';
import { FORMAL_ROOT, resolveToolchain } from '../src/toolchain';

const toolchain = resolveToolchain();
const built = buildLean(toolchain, ['DbSchema.Vectors']);
if (!built.ok) throw new Error(built.output);
writeFileSync(
  join(FORMAL_ROOT, 'vectors', 'server-plan.json'),
  runVectorGenerator(toolchain)
);
