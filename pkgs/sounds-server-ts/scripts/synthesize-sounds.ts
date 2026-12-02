// @io-wall-ok filesystem process
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { assetPathFor, SYNTH_RECIPES } from './synth/catalog';
import { toWav } from './synth/dsp';
import { renderRecipe } from './synth/kit';

const log = createLogger({ name: 'sounds:synthesize', now: wallClock.now });

const ASSETS = path.resolve(import.meta.dir, '../../sounds-shared-ts/assets');
const SCRATCH = path.resolve(import.meta.dir, '../.cache/synth');

async function encodeMp3(wavPath: string, mp3Path: string): Promise<void> {
  await mkdir(path.dirname(mp3Path), { recursive: true });
  const encoder = Bun.spawn(
    [
      'ffmpeg',
      '-y',
      '-v',
      'error',
      '-i',
      wavPath,
      '-ac',
      '1',
      '-ar',
      '44100',
      '-codec:a',
      'libmp3lame',
      '-qscale:a',
      '2',
      mp3Path,
    ],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  const code = await encoder.exited;
  if (code !== 0) {
    throw new Error(
      `ffmpeg failed for ${mp3Path}: ${await new Response(encoder.stderr).text()}`
    );
  }
}

async function main(): Promise<void> {
  await mkdir(SCRATCH, { recursive: true });
  for (const recipe of SYNTH_RECIPES) {
    const relative = assetPathFor(recipe.id);
    const wavPath = path.join(SCRATCH, `${recipe.id}.wav`);
    const samples = renderRecipe(recipe, { detuneCents: 0, seedOffset: 0 });
    await Bun.write(wavPath, toWav(samples));
    await encodeMp3(wavPath, path.join(ASSETS, relative));
  }
  log.info(`Synthesized ${String(SYNTH_RECIPES.length)} sounds`);
}

await main();
