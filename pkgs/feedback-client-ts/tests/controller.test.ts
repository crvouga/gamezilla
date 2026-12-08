import { describe, expect, test } from 'bun:test';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_SCREENSHOTS,
} from '@pkgs/feedback-shared-ts/bug-report';
import { RETRY_MS, SCREENSHOT_DEADLINE_MS } from '../src/controller';
import { chosen, chosenVideo, createDevice, PNG, settle } from './support';

async function sendUnanswered(device: ReturnType<typeof createDevice>) {
  device.answer = 'later';
  await device.controller.open();
  device.controller.describe('The board froze');
  await device.controller.send();
  await device.controller.settled();
}

describe('pictures on a bug report', () => {
  // regression: feedback-concurrent-attachments
  test('pictures added at once never pass the limit', async () => {
    const device = createDevice();
    await device.controller.open();
    const adding = [1, 2, 3, 4].map(() =>
      device.controller.addFiles([chosen()])
    );
    await Promise.all(adding);
    expect(device.controller.state().notice).toBe('too-many');
    expect(device.controller.state().screenshots).toHaveLength(MAX_SCREENSHOTS);
    expect(device.controller.state().adding).toBe(0);
  });

  // regression: feedback-attachment-send-race
  test('sending waits for a picture still being saved', async () => {
    const device = createDevice();
    await device.controller.open();
    device.controller.describe('The board froze');
    let finishReading: (bytes: Uint8Array) => void = () => undefined;
    const slow = new Promise<Uint8Array>((resolve) => {
      finishReading = resolve;
    });
    void device.controller.addFiles([chosen(PNG, () => slow)]);
    const sending = device.controller.send();
    await settle();
    expect(device.sent).toHaveLength(0);
    finishReading(PNG);
    await sending;
    expect(device.sent[0]?.files.pictures).toHaveLength(2);
    expect(device.controller.state().notice).toBe('sent');
  });

  test('a file that only claims to be a picture is kept as an attachment, never a screenshot', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles([
      chosen(new TextEncoder().encode('<script>alert(1)</script>')),
    ]);
    expect(device.controller.state().notice).toBeNull();
    expect(device.controller.state().screenshots).toHaveLength(1);
    expect(device.controller.state().attachments).toHaveLength(1);
  });
});

describe('a screenshot still being taken', () => {
  // regression: bug-report-opens-only-after-its-screenshot
  test('the bug report opens at once while its screenshot is still being taken', async () => {
    const device = createDevice();
    let finish: (file: { contentType: string; bytes: Uint8Array }) => void =
      () => undefined;
    device.capture = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    await device.controller.ready;
    await device.controller.open();
    expect(device.controller.state().open).toBe(true);
    expect(device.controller.state().screenshots).toHaveLength(0);
    expect(device.controller.state().adding).toBe(1);
    finish({ contentType: 'image/png', bytes: PNG });
    await device.controller.settled();
    expect(device.controller.state().screenshots).toHaveLength(1);
    expect(device.controller.state().adding).toBe(0);
  });

  test('a screenshot that never arrives does not keep the bug report shut', async () => {
    const device = createDevice();
    device.capture = () => new Promise(() => undefined);
    await device.controller.ready;
    await device.controller.open();
    expect(device.controller.state().open).toBe(true);
    device.clock.advance(SCREENSHOT_DEADLINE_MS);
    await device.controller.settled();
    expect(device.controller.state().screenshots).toHaveLength(0);
    expect(device.controller.state().adding).toBe(0);
  });

  test('sending waits for the screenshot still being taken', async () => {
    const device = createDevice();
    let finish: (file: { contentType: string; bytes: Uint8Array }) => void =
      () => undefined;
    device.capture = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    await device.controller.ready;
    await device.controller.open();
    device.controller.describe('The board froze');
    const sending = device.controller.send();
    await settle();
    expect(device.sent).toHaveLength(0);
    finish({ contentType: 'image/png', bytes: PNG });
    await sending;
    expect(device.sent[0]?.files.pictures).toHaveLength(1);
  });
});

describe('instant opening and multi-file selection', () => {
  test('opening the bug report is synchronous with an immediate loading state before storage or screenshot settles', async () => {
    const device = createDevice();
    device.capture = () => new Promise(() => undefined);
    await device.controller.ready;
    const opening = device.controller.open();
    expect(device.controller.state().open).toBe(true);
    expect(device.controller.state().adding).toBe(1);
    expect(device.controller.state().screenshots).toHaveLength(0);
    await opening;
  });

  test('opening before initial draft load finishes opens immediately and cancels cleanly if closed first', async () => {
    const device = createDevice();
    device.capture = () => new Promise(() => undefined);
    const opening = device.controller.open();
    expect(device.controller.state().open).toBe(true);
    device.controller.close();
    expect(device.controller.state().open).toBe(false);
    await opening;
    expect(device.controller.state().open).toBe(false);
  });

  test('selecting multiple files at once adds valid pictures and attachments up to each limit', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.settled();
    await device.controller.addFiles([
      chosen(),
      chosen(),
      chosen(),
      chosen(),
      chosenVideo(),
      chosenVideo(),
    ]);
    expect(device.controller.state().screenshots).toHaveLength(MAX_SCREENSHOTS);
    expect(device.controller.state().attachments).toHaveLength(2);
    expect(device.controller.state().notice).toBe('too-many');
    expect(device.controller.state().adding).toBe(0);
  });
});

describe('a bug report the team could not be reached for', () => {
  // regression: feedback-send-intent-lost-on-close
  test('is sent after the app is opened again when it closed mid-send', async () => {
    const device = createDevice();
    device.unanswered = true;
    await device.controller.open();
    device.controller.describe('The board froze');
    void device.controller.send();
    await settle();
    expect(device.sent).toHaveLength(1);
    device.controller.dispose();
    const reopened = createDevice(device.store);
    await reopened.controller.ready;
    await settle();
    await reopened.controller.settled();
    expect(reopened.sent.map((sent) => sent.submission.id)).toEqual([
      device.sent[0]?.submission.id ?? '',
    ]);
    expect(reopened.controller.state().waiting).toBe(0);
  });

  test('is kept and sent again as the same bug report', async () => {
    const device = createDevice();
    await sendUnanswered(device);
    expect(device.controller.state().waiting).toBe(1);
    expect(device.controller.state().notice).toBe('later');
    device.answer = 'sent';
    device.clock.advance(RETRY_MS);
    await settle();
    await device.controller.settled();
    expect(device.controller.state().waiting).toBe(0);
    expect(device.sent).toHaveLength(2);
    expect(device.sent[1]?.submission.id).toBe(device.sent[0]?.submission.id);
    expect(device.sent[1]?.files.pictures).toHaveLength(1);
  });

  // regression: feedback-reload-repeats-submission
  test('is sent as the same bug report after the app is opened again', async () => {
    const device = createDevice();
    await sendUnanswered(device);
    const reopened = createDevice(device.store);
    await reopened.controller.ready;
    await settle();
    await reopened.controller.settled();
    expect(reopened.sent.map((sent) => sent.submission.id)).toEqual([
      device.sent[0]?.submission.id ?? '',
    ]);
    expect(reopened.controller.state().waiting).toBe(0);
  });
});

describe('a bug report kept while the team stays out of reach', () => {
  test('is tried less often while the team stays out of reach', async () => {
    const device = createDevice();
    await sendUnanswered(device);
    device.clock.advance(RETRY_MS);
    await settle();
    await device.controller.settled();
    expect(device.sent).toHaveLength(2);
    device.clock.advance(RETRY_MS);
    await settle();
    await device.controller.settled();
    expect(device.sent).toHaveLength(2);
    device.clock.advance(RETRY_MS);
    await settle();
    await device.controller.settled();
    expect(device.sent).toHaveLength(3);
  });

  test('gives way to the bug reports kept before it', async () => {
    const device = createDevice();
    await sendUnanswered(device);
    device.controller.close();
    await device.controller.open();
    device.controller.describe('The hint never appeared');
    await device.controller.send();
    await device.controller.settled();
    expect(device.controller.state().waiting).toBe(2);
    device.answer = 'sent';
    device.clock.advance(RETRY_MS);
    await settle();
    await device.controller.settled();
    expect(device.controller.state().waiting).toBe(0);
    expect(
      device.sent.slice(-2).map((sent) => sent.submission.description)
    ).toEqual(['The board froze', 'The hint never appeared']);
  });
});

describe('a bug report sent past the daily limit', () => {
  const HOUR_MS = 60 * RETRY_MS;
  const DAY_HOURS = 24;

  test('is kept, and reaches the team once the next day starts', async () => {
    const device = createDevice();
    device.answer = 'limit';
    await device.controller.open();
    device.controller.describe('The board froze');
    await device.controller.send();
    await device.controller.settled();
    expect(device.controller.state()).toMatchObject({
      phase: 'done',
      notice: 'limit',
      waiting: 1,
      description: '',
    });
    device.answer = 'sent';
    const day = new Date(device.clock.now()).getUTCDate();
    const nextHourIsToday = () =>
      new Date(device.clock.now() + HOUR_MS).getUTCDate() === day;
    for (let hour = 0; hour < DAY_HOURS && nextHourIsToday(); hour++) {
      device.clock.advance(HOUR_MS);
      await settle();
      await device.controller.settled();
    }
    expect(device.sent).toHaveLength(1);
    expect(device.controller.state().waiting).toBe(1);
    device.clock.advance(2 * HOUR_MS);
    await settle();
    await device.controller.settled();
    expect(device.sent).toHaveLength(2);
    expect(device.controller.state().waiting).toBe(0);
    expect(device.sent.at(-1)?.submission.id).toBe(
      device.sent[0]?.submission.id
    );
  });
});

describe('a bug report the team refuses for good', () => {
  test('is given back: its person is told, and the draft keeps its description', async () => {
    const device = createDevice();
    device.answer = 'failed';
    await device.controller.open();
    device.controller.describe('The board froze after a move');
    await device.controller.send();
    await device.controller.settled();
    expect(device.sent).toHaveLength(1);
    expect(device.controller.state()).toMatchObject({
      open: true,
      phase: 'draft',
      notice: 'failed',
      description: 'The board froze after a move',
      waiting: 0,
    });
    const reopened = createDevice(device.store);
    await reopened.controller.ready;
    await reopened.controller.settled();
    expect(reopened.controller.state().description).toBe(
      'The board froze after a move'
    );
    expect(reopened.sent).toHaveLength(0);
  });
});

describe('a draft', () => {
  test('survives the app being opened again', async () => {
    const device = createDevice();
    await device.controller.open();
    device.controller.describe('Half a thought');
    await device.controller.settled();
    const reopened = createDevice(device.store);
    await reopened.controller.ready;
    expect(reopened.controller.state().description).toBe('Half a thought');
  });

  test('keeps a screenshot removed when it is opened again', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.settled();
    const [taken] = device.controller.state().screenshots;
    device.controller.removeScreenshot(taken?.id ?? '');
    device.controller.close();
    await device.controller.open();
    expect(device.controller.state().screenshots).toHaveLength(0);
    await device.controller.settled();
    const reopened = createDevice(device.store);
    await reopened.controller.open();
    expect(reopened.controller.state().screenshots).toHaveLength(0);
  });

  test('is gone from the device once discarded', async () => {
    const device = createDevice();
    await device.controller.open();
    device.controller.describe('Half a thought');
    await device.controller.addFiles([chosen()]);
    await device.controller.discard();
    expect(device.controller.state()).toMatchObject({
      open: false,
      description: '',
      screenshots: [],
    });
    expect(await device.store.listKeys('')).toEqual([]);
    const reopened = createDevice(device.store);
    await reopened.controller.ready;
    expect(reopened.controller.state().description).toBe('');
    expect(reopened.sent).toHaveLength(0);
  });

  test('is not sent without a description', async () => {
    const device = createDevice();
    await device.controller.open();
    device.controller.describe('   ');
    await device.controller.send();
    expect(device.sent).toHaveLength(0);
    expect(device.controller.state().notice).toBe('describe');
  });
});

describe('a bug report about one thing on the screen', () => {
  const SUBJECT = {
    testIds: ['example-settings'],
    component: null,
    screen: null,
    name: 'Settings',
    role: 'button',
    box: { x: 10, y: 20, width: 100, height: 40 },
    viewport: { width: 1280, height: 800 },
    pointer: { x: 30, y: 30 },
    selectedText: null,
  };

  test('its screenshot marks the thing and the team is told which thing it is', async () => {
    const device = createDevice();
    await device.controller.open(SUBJECT);
    expect(device.highlights).toEqual([SUBJECT.box]);
    device.controller.describe('Settings does nothing');
    await device.controller.send();
    expect(device.sent[0]?.submission.subject).toEqual(SUBJECT);
  });

  test('one opened any other way marks nothing and is about nothing in particular', async () => {
    const device = createDevice();
    await device.controller.open();
    expect(device.highlights).toEqual([null]);
    device.controller.describe('The board froze');
    await device.controller.send();
    expect('subject' in (device.sent[0]?.submission ?? {})).toBe(false);
  });

  test('a draft already started keeps what it was about', async () => {
    const device = createDevice();
    await device.controller.open();
    device.controller.describe('The board froze');
    device.controller.close();
    await device.controller.open(SUBJECT);
    expect(device.highlights).toEqual([null]);
    await device.controller.send();
    expect('subject' in (device.sent[0]?.submission ?? {})).toBe(false);
  });

  test('a fresh draft forgets the thing an earlier, unstarted one was about', async () => {
    const device = createDevice();
    await device.controller.open(SUBJECT);
    device.controller.close();
    await device.controller.open();
    device.controller.describe('The board froze');
    await device.controller.send();
    expect('subject' in (device.sent[0]?.submission ?? {})).toBe(false);
  });
});

describe('attachments on a bug report', () => {
  test('files dropped together are all added, each by its kind', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles([
      chosen(),
      chosenVideo(),
      chosenVideo('log.txt'),
    ]);
    const state = device.controller.state();
    expect(state.screenshots).toHaveLength(2);
    expect(state.attachments.map((file) => file.name)).toEqual([
      'froze.mp4',
      'log.txt',
    ]);
    expect(state.notice).toBeNull();
    expect(state.adding).toBe(0);
  });

  test('attachments added at once never pass the limit and the person is told what to do', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles(
      Array.from({ length: MAX_ATTACHMENTS + 2 }, () => chosenVideo())
    );
    expect(device.controller.state().attachments).toHaveLength(MAX_ATTACHMENTS);
    expect(device.controller.state().notice).toBe('too-many-attachments');
  });

  test('a file over 25 MB is refused before it is read', async () => {
    const device = createDevice();
    await device.controller.open();
    const read = () => Promise.reject(new Error('never read'));
    await device.controller.addFiles([
      {
        name: 'dump.pdf',
        contentType: 'application/pdf',
        size: MAX_ATTACHMENT_BYTES + 1,
        read,
      },
    ]);
    expect(device.controller.state().notice).toBe('attachment-too-large');
    expect(device.controller.state().attachments).toHaveLength(0);
  });

  test('one refusal among dropped files is kept while the rest are added', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles([
      { ...chosenVideo('huge.mov'), size: MAX_ATTACHMENT_BYTES + 1 },
      chosenVideo('small.mp4'),
    ]);
    expect(device.controller.state().notice).toBe('attachment-too-large');
    expect(
      device.controller.state().attachments.map((file) => file.name)
    ).toEqual(['small.mp4']);
  });
});

describe('attachments kept on a bug report', () => {
  test('a file that cannot be read says the bug report could not take it', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles([
      { ...chosenVideo(), read: () => Promise.reject(new Error('gone')) },
    ]);
    expect(device.controller.state().notice).toBe('failed');
    expect(device.controller.state().adding).toBe(0);
  });

  test('attachments survive reopening the app and reach the team with their names', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles([chosenVideo('froze.mp4')]);
    await device.controller.settled();
    const reopened = createDevice(device.store);
    await reopened.controller.ready;
    expect(
      reopened.controller.state().attachments.map((file) => file.name)
    ).toEqual(['froze.mp4']);
    await reopened.controller.open();
    reopened.controller.describe('The board froze');
    await reopened.controller.send();
    const [attachment] = reopened.sent[0]?.files.attachments ?? [];
    expect(attachment?.name).toBe('froze.mp4');
    expect(attachment?.contentType).toBe('video/mp4');
    expect(reopened.controller.state().attachments).toHaveLength(0);
  });

  test('a removed attachment is never sent', async () => {
    const device = createDevice();
    await device.controller.open();
    await device.controller.addFiles([chosenVideo()]);
    const [only] = device.controller.state().attachments;
    device.controller.removeAttachment(only?.id ?? '');
    device.controller.describe('The board froze');
    await device.controller.send();
    expect(device.sent[0]?.files.attachments).toHaveLength(0);
  });

  test('a bug report kept for later is sent with its attachments', async () => {
    const device = createDevice();
    device.answer = 'later';
    await device.controller.open();
    await device.controller.addFiles([chosenVideo('froze.mp4')]);
    device.controller.describe('The board froze');
    await device.controller.send();
    device.answer = 'sent';
    await device.controller.flush();
    const [first, second] = device.sent;
    expect(first?.files.attachments).toHaveLength(1);
    expect(second?.files.attachments.map((file) => file.name)).toEqual([
      'froze.mp4',
    ]);
  });
});
