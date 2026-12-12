import { mkdir, writeFile } from 'node:fs/promises';
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '../../../storybook/browser-test';
import {
  summarizeLongTasks,
  traceWindow,
} from '../../../storybook/long-task-trace';
import {
  prepareSokobanMoves,
  runSokobanMoves,
  walking,
} from '../../../storybook/sokoban-timed-input';
import { counts, openSokoban } from '../sokoban-overhaul/evidence';

type CpuProfile = {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number };
  }[];
  samples: number[];
  timeDeltas: number[];
};

function summarize(profile: CpuProfile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const totals = new Map<string, number>();
  profile.samples.forEach((id, index) => {
    const frame = nodes.get(id)?.callFrame;
    if (!frame) return;
    const name = `${frame.functionName || '(anonymous)'} ${frame.url}:${frame.lineNumber + 1}`;
    totals.set(
      name,
      (totals.get(name) ?? 0) + (profile.timeDeltas[index] ?? 0)
    );
  });
  return [...totals]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 40)
    .map(([name, micros]) => ({ name, ms: micros / 1000 }));
}

function isNumberList(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'number')
  );
}

function isCallFrame(
  value: unknown
): value is CpuProfile['nodes'][number]['callFrame'] {
  return (
    typeof value === 'object' &&
    value !== null &&
    'functionName' in value &&
    typeof value.functionName === 'string' &&
    'url' in value &&
    typeof value.url === 'string' &&
    'lineNumber' in value &&
    typeof value.lineNumber === 'number'
  );
}

function isCpuNode(value: unknown): value is CpuProfile['nodes'][number] {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'number' &&
    'callFrame' in value &&
    isCallFrame(value.callFrame)
  );
}

function isCpuProfile(value: unknown): value is CpuProfile {
  return (
    typeof value === 'object' &&
    value !== null &&
    'nodes' in value &&
    Array.isArray(value.nodes) &&
    value.nodes.every(isCpuNode) &&
    'samples' in value &&
    isNumberList(value.samples) &&
    'timeDeltas' in value &&
    isNumberList(value.timeDeltas)
  );
}

function profileFrom(stopped: unknown): CpuProfile {
  if (
    typeof stopped === 'object' &&
    stopped !== null &&
    'profile' in stopped &&
    isCpuProfile(stopped.profile)
  )
    return stopped.profile;
  throw new Error('Profiler.stop did not return a CPU profile');
}

test.use({ viewport: { width: 320, height: 740 }, trace: 'off', video: 'off' });

async function captureSokobanCloseViewProfile(page: Page, info: TestInfo) {
  await openSokoban(page, 'puzzle--maximum-board');
  const board = page.getByTestId('sokoban-board');
  await page.getByRole('button', { name: 'Look closer' }).click();
  await expect(board.getByRole('img')).toHaveCount(36);
  for (let move = 0; move < 5; move++) await board.press('ArrowRight');
  await counts(page, 5, 5);
  await board.getByRole('button', { name: 'Push H2: floor, crate' }).click();
  await counts(page, 6, 6);
  const moves = await prepareSokobanMoves(page);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
      window.onkeydown = null;
    });
    await board.focus();
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    await runSokobanMoves(page, walking(6), moves.readAfterFrame);
    const profile = profileFrom(await cdp.send('Profiler.stop'));
    await counts(page, 26, 6);
    const trace = await traceWindow(cdp, () =>
      runSokobanMoves(page, walking(26), moves.readAfterFrame)
    );
    await counts(page, 46, 6);
    process.stdout.write(
      `SOKOBAN_LONG_TASKS ${JSON.stringify({
        test: info.title,
        tasks: summarizeLongTasks(trace),
      })}\n`
    );
    await mkdir(info.outputDir, { recursive: true });
    const path = info.outputPath('sokoban-close-view.cpuprofile');
    await writeFile(path, JSON.stringify(profile));
    await info.attach('sokoban-close-view.cpuprofile', {
      path,
      contentType: 'application/json',
    });
    process.stdout.write(
      `SOKOBAN_CPU_PROFILE ${JSON.stringify({
        test: info.title,
        cpuSlowdown: 4,
        viewport: page.viewportSize(),
        workerIndex: info.workerIndex,
        heaviestSelfTime: summarize(profile),
        limits:
          'Separate diagnostic trial without video/trace; profiling adds overhead. These times are not a responsiveness verdict.',
      })}\n`
    );
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await cdp.detach();
    await moves.dispose();
  }
}

test('storybook integration: Sokoban maximum close view CPU profile at 4x for diagnosis', async ({
  page,
}, info) => {
  await captureSokobanCloseViewProfile(page, info);
});
