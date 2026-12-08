import { expect } from 'bun:test';
import type { FeedbackReportingWorld } from '@pkgs/feedback-harness-ts/feedback';
import {
  addFiles,
  deviceCompressesNoVideos,
  dragFilesAway,
  dragFilesOver,
  dropFiles,
  haveAttachments,
  readAttachments,
  readNotice,
  readShowsWhereToDrop,
  readTeamBugReport,
  removeAttachment,
} from '@pkgs/feedback-harness-ts/feedback';
import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';

const { Given, When, Then } = stepsFor<Run<FeedbackReportingWorld>>();

const PICTURE = { contentType: 'image/png' } as const;
const VIDEO = { contentType: 'video/mp4' } as const;
const DOCUMENT = { contentType: 'application/pdf' } as const;

Given('Alice has a bug report with {int} attachment(s)', (w, count: number) =>
  w.apply(haveAttachments, count)
);
Given('Alice has removed the attachment', (w) => w.apply(removeAttachment));
Given("Alice's device cannot compress videos", (w) =>
  w.apply(deviceCompressesNoVideos)
);
Given('Alice is dragging a video over the bug report', (w) =>
  w.apply(dragFilesOver, VIDEO)
);
When('Alice adds a video', (w) => w.apply(addFiles, [VIDEO]));
When('Alice adds a video of {int} MB', (w, megabytes: number) =>
  w.apply(addFiles, [{ ...VIDEO, megabytes }])
);
When('Alice adds a document of {int} MB', (w, megabytes: number) =>
  w.apply(addFiles, [{ ...DOCUMENT, megabytes }])
);
When('Alice adds something that is not a picture', (w) =>
  w.apply(addFiles, [DOCUMENT])
);
When('Alice removes the attachment', (w) => w.apply(removeAttachment));
When('Alice drops a picture onto the bug report', (w) =>
  w.apply(dropFiles, [PICTURE])
);
When('Alice drops a video onto the bug report', (w) =>
  w.apply(dropFiles, [VIDEO])
);
When('Alice drops a picture and a video onto the bug report', (w) =>
  w.apply(dropFiles, [PICTURE, VIDEO])
);
When(
  'Alice drops a document of {int} MB onto the bug report',
  (w, megabytes: number) => w.apply(dropFiles, [{ ...DOCUMENT, megabytes }])
);
When('Alice drags a video over the bug report', (w) =>
  w.apply(dragFilesOver, VIDEO)
);
When('Alice drags the video away', (w) => w.apply(dragFilesAway, VIDEO));
Then("Alice's bug report has {int} attachment(s)", async (w, count: number) =>
  expect(await w.read(readAttachments)).toBe(count)
);
Then(
  "the team's bug report from Alice has {int} attachment(s)",
  async (w, count: number) =>
    expect((await w.read(readTeamBugReport))?.attachments).toBe(count)
);
Then('Alice is told a bug report carries at most 4 attachments', async (w) =>
  expect(await w.read(readNotice)).toBe('too-many-attachments')
);
Then('Alice is told a file can be up to 25 MB', async (w) =>
  expect(await w.read(readNotice)).toBe('attachment-too-large')
);
Then('the bug report shows where to drop files', async (w) =>
  expect(await w.read(readShowsWhereToDrop)).toBe(true)
);
Then('the bug report shows no place to drop files', async (w) =>
  expect(await w.read(readShowsWhereToDrop)).toBe(false)
);
