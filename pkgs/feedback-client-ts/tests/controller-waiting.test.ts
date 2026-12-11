import { describe, expect, test } from 'bun:test';
import { RETRY_MS } from '../src/controller';
import { createDevice, type Sent, settle } from './support';

type Device = ReturnType<typeof createDevice>;

async function sendReport(device: Device, description: string) {
  device.controller.close();
  await device.controller.open();
  device.controller.describe(description);
  await device.controller.send();
  await device.controller.settled();
}

async function keepUnanswered(device: Device, description: string) {
  device.answer = 'later';
  await sendReport(device, description);
}

const stuckOn = (description: string) => (submission: Sent['submission']) =>
  submission.description === description ? ('later' as const) : 'sent';

// regression: feedback-stuck-report-blocks-queue
describe('a kept bug report the team keeps turning away', () => {
  test('does not hold back a new bug report sent after it', async () => {
    const device = createDevice();
    await keepUnanswered(device, 'The board froze');
    device.answerTo = stuckOn('The board froze');
    await sendReport(device, 'The hint never appeared');
    expect(device.controller.state()).toMatchObject({
      notice: 'sent',
      waiting: 1,
    });
    expect(device.sent.at(-1)?.submission.description).toBe(
      'The hint never appeared'
    );
  });

  test('does not hold back the bug reports kept after it', async () => {
    const device = createDevice();
    await keepUnanswered(device, 'The board froze');
    await keepUnanswered(device, 'The hint never appeared');
    expect(device.controller.state().waiting).toBe(2);
    device.answerTo = stuckOn('The board froze');
    device.clock.advance(RETRY_MS);
    await settle();
    await device.controller.settled();
    expect(device.controller.state().waiting).toBe(1);
    expect(device.sent.at(-1)?.submission.description).toBe(
      'The hint never appeared'
    );
  });
});
