// @io-wall-ok filesystem process
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import type { SonicLayer } from '@pkgs/sounds-shared-ts/sonic-identity';
import {
  SONIC_LAYERS,
  SONIC_MASTER,
} from '@pkgs/sounds-shared-ts/sonic-identity';
import { CURATED_SOUNDS } from './curate-mapping';
import { recordedLayerFor } from './recorded-layers';
import type { Samples } from './synth/dsp';
import { capDuration, finish, SAMPLE_RATE, toWav, trimTail } from './synth/dsp';

const log = createLogger({ name: 'sounds:curate', now: wallClock.now });

const ROOT = path.join(import.meta.dir, '..');
const ASSETS = path.resolve(ROOT, '../sounds-shared-ts/assets');
const STAGING = path.join(ROOT, '.cache', 'kenney', 'staging');

async function decodeSource(sourcePath: string): Promise<Samples> {
  const decoder = Bun.spawn(
    [
      'ffmpeg',
      '-v',
      'error',
      '-i',
      sourcePath,
      '-af',
      'silenceremove=start_periods=1:start_silence=0.01:start_threshold=-50dB',
      '-ac',
      '1',
      '-ar',
      String(SAMPLE_RATE),
      '-f',
      'f32le',
      '-',
    ],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  const bytes = await new Response(decoder.stdout).arrayBuffer();
  if ((await decoder.exited) !== 0) {
    throw new Error(`ffmpeg could not decode ${sourcePath}`);
  }
  return new Float32Array(bytes);
}

function masterRecording(samples: Samples, layer: SonicLayer): Samples {
  const spec = SONIC_LAYERS[layer];
  const trimmed = capDuration(
    trimTail(samples, SONIC_MASTER.tailFloorDecibels),
    spec.maxDurationMs - SONIC_MASTER.encoderPaddingMs
  );
  return finish(trimmed, {
    loudnessDecibels: spec.loudnessDecibels,
    ceilingDecibels: SONIC_MASTER.peakCeilingDecibels,
    fadeOutMs: SONIC_MASTER.fadeOutMs,
  });
}

async function convertSource(
  sourcePath: string,
  destPath: string,
  layer: SonicLayer
): Promise<void> {
  await mkdir(path.dirname(destPath), { recursive: true });
  const mastered = masterRecording(await decodeSource(sourcePath), layer);
  const wavPath = path.join(ROOT, '.cache', 'synth', 'recorded.wav');
  await mkdir(path.dirname(wavPath), { recursive: true });
  await Bun.write(wavPath, toWav(mastered));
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
      destPath,
    ],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  if ((await encoder.exited) !== 0) {
    throw new Error(
      `ffmpeg failed for ${sourcePath}: ${await new Response(encoder.stderr).text()}`
    );
  }
}

function resolveSource(relativeSource: string): string {
  const direct = path.join(STAGING, relativeSource);
  return direct;
}

async function main(): Promise<void> {
  let converted = 0;
  for (const sound of CURATED_SOUNDS) {
    const sourcePath = resolveSource(sound.sourceFile);
    if (!(await Bun.file(sourcePath).exists())) {
      throw new Error(`Missing source file: ${sourcePath}`);
    }
    const destPath = path.join(ASSETS, sound.relativePath);
    await convertSource(sourcePath, destPath, recordedLayerFor(sound.id));
    converted += 1;
    log.info(`Curated ${sound.id} -> ${sound.relativePath}`);
  }
  log.info(`Curated ${converted} sounds into ${ASSETS}`);
}

await main();
