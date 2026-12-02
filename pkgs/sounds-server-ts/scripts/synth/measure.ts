// @io-wall-ok process
import { gainToDecibels, peakOf, SAMPLE_RATE, windowedRms } from './dsp';

export type Measurement = {
  readonly durationMs: number;
  readonly peakDecibels: number;
  readonly loudnessDecibels: number;
};

async function decodeToSamples(filePath: string): Promise<Float32Array> {
  const process = Bun.spawn(
    [
      'ffmpeg',
      '-v',
      'error',
      '-i',
      filePath,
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
  const bytes = await new Response(process.stdout).arrayBuffer();
  const code = await process.exited;
  if (code !== 0) {
    throw new Error(`ffmpeg could not decode ${filePath}`);
  }
  return new Float32Array(bytes);
}

export async function measureAsset(filePath: string): Promise<Measurement> {
  const samples = await decodeToSamples(filePath);
  return {
    durationMs: Math.round((samples.length * 1000) / SAMPLE_RATE),
    peakDecibels: Math.round(gainToDecibels(peakOf(samples)) * 10) / 10,
    loudnessDecibels:
      Math.round(gainToDecibels(windowedRms(samples)) * 10) / 10,
  };
}
