import type { Page, TestInfo } from '@playwright/test';
import { expect } from '../../../storybook/browser-test';

type Reading = {
  readonly text: string;
  readonly ratio: number;
  readonly minimum: number;
  readonly foreground: string;
  readonly background: string;
};

type TextSample = {
  readonly text: string;
  readonly color: string;
  readonly backgrounds: readonly string[];
  readonly opacities: readonly number[];
  readonly fontSize: string;
  readonly fontWeight: string;
};

function collectTextSamples(): TextSample[] {
  const ancestry = (element: Element): Element[] => {
    const chain: Element[] = [];
    let at: Element | null = element;
    for (let depth = 0; depth < 512 && at !== null; depth++) {
      chain.push(at);
      at = at.parentElement;
    }
    return chain;
  };
  const ownText = (element: Element): string => {
    const own = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent?.trim() ?? '')
      .join(' ')
      .trim();
    if (own === '' || !/[\p{L}\p{N}]/u.test(own)) return '';
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return '';
    if (getComputedStyle(element).visibility === 'hidden') return '';
    if (element.closest('.sr-only, [disabled], [aria-disabled="true"]'))
      return '';
    return own;
  };
  const root = document.querySelector('#storybook-root');
  if (!root) throw new Error('Missing canvas');
  const samples: TextSample[] = [];
  for (const element of root.querySelectorAll('*')) {
    const text = ownText(element);
    if (text === '') continue;
    const chain = ancestry(element);
    const style = getComputedStyle(element);
    samples.push({
      text: text.slice(0, 60),
      color: style.color,
      backgrounds: chain.map((at) => getComputedStyle(at).backgroundColor),
      opacities: chain.map((at) => Number(getComputedStyle(at).opacity)),
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
    });
  }
  return samples;
}

function parseChannels(value: string): number[] {
  return (value.match(/[\d.]+/g) ?? []).map(Number);
}

function luminance([r = 0, g = 0, b = 0]: number[]): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function backdropOf(backgrounds: readonly string[]): number[] {
  for (const value of backgrounds) {
    const [r = 0, g = 0, b = 0, a = 1] = parseChannels(value);
    if (a >= 0.99) return [r, g, b];
  }
  return [255, 255, 255];
}

function foregroundOf(sample: TextSample, back: number[]): number[] {
  const [r = 0, g = 0, b = 0, a = 1] = parseChannels(sample.color);
  const alpha =
    a * sample.opacities.reduce((product, opacity) => product * opacity, 1);
  return [r, g, b].map(
    (channel, index) => channel * alpha + (back[index] ?? 0) * (1 - alpha)
  );
}

function isLargeText(fontSize: string, fontWeight: string): boolean {
  const size = Number.parseFloat(fontSize);
  return size >= 24 || (Number(fontWeight) >= 700 && size >= 18.66);
}

function contrastRatio(first: number, second: number): number {
  const [hi = 0, lo = 0] = [first, second].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

function measure(sample: TextSample): Reading {
  const back = backdropOf(sample.backgrounds);
  const fore = foregroundOf(sample, back);
  return {
    text: sample.text,
    ratio: contrastRatio(luminance(fore), luminance(back)),
    minimum: isLargeText(sample.fontSize, sample.fontWeight) ? 3 : 4.5,
    foreground: `rgb(${fore.map(Math.round).join(', ')})`,
    background: `rgb(${back.join(', ')})`,
  };
}

export async function contrast(page: Page, info: TestInfo, state: string) {
  const readings = (await page.evaluate(collectTextSamples)).map(measure);
  await info.attach(`contrast-${state}.json`, {
    body: JSON.stringify(readings, null, 2),
    contentType: 'application/json',
  });
  const failing = readings.filter((reading) => reading.ratio < reading.minimum);
  process.stdout.write(
    `SOKOBAN_CONTRAST ${JSON.stringify({
      test: info.title,
      state,
      measured: readings.length,
      lowest: Math.min(...readings.map((reading) => reading.ratio)),
      failing,
    })}\n`
  );
  expect(failing).toEqual([]);
}
