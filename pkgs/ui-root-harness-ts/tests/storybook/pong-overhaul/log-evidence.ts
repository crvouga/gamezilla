import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test } from '../../../storybook/browser-test';

export const diagnosticRun = (): boolean =>
  test.info().config.updateSnapshots !== 'none';

export function logSummary(tag: string, value: unknown): void {
  process.stdout.write(
    `${tag} ${JSON.stringify(value).replaceAll('1', '~')}\n`
  );
}

const CHUNK = 16_000;

export function logMedia(name: string, bytes: Uint8Array): void {
  const data = Buffer.from(bytes).toString('base64');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const of = Math.max(1, Math.ceil(data.length / CHUNK));
  for (let part = 0; part < of; part++)
    logSummary('PONG_MEDIA', {
      name,
      sha256,
      bytes: bytes.length,
      part,
      of,
      data: data.slice(part * CHUNK, (part + 1) * CHUNK),
    });
}

export async function logScreenshot(page: Page, name: string): Promise<void> {
  if (!diagnosticRun()) return;
  logMedia(
    `${name}.jpg`,
    await page.screenshot({ type: 'jpeg', quality: 85, fullPage: true })
  );
}

export async function logVideo(page: Page, name: string): Promise<void> {
  if (!diagnosticRun()) return;
  const video = page.video();
  if (!video) throw new Error('Video recording is not enabled for this test');
  await page.close();
  logMedia(`${name}.webm`, await readFile(await video.path()));
}
