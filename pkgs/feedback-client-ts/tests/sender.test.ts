import { describe, expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { registerFeedbackCredentials } from '@pkgs/feedback-shared-ts/context';
import type { BugReportSubmission } from '@pkgs/feedback-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import {
  bugReportEndpoint,
  createBugReportSender,
  SEND_DEADLINE_MS,
} from '../src/sender';
import { PNG } from './support';

const SUBMISSION: BugReportSubmission = {
  schema: 'bug-report/v1',
  id: '2f1c8f0e-6f1f-4e0b-9d59-1f6f1c0a8b11',
  reporterId: '7b0e3c52-0d6a-4f43-8a55-5d1d4a4a2c9e',
  description: 'The board froze',
  createdAt: '2026-11-11T10:00:00.000Z',
  debugInfo: { events: [], details: [] },
};

const NO_FILES = { pictures: [], attachments: [] };

function sender(http: HttpClient) {
  const { clock, timers } = createHarnessClock();
  return {
    clock,
    send: createBugReportSender({ http, endpoint: '/api/bug-reports', timers }),
  };
}

describe('sending a bug report', () => {
  // regression: feedback-http-ignores-abort
  // regression: feedback-evidence-ignores-abort
  test('answers by the deadline over a connection that ignores being cancelled', async () => {
    let signal: AbortSignal | null | undefined;
    const { clock, send } = sender({
      fetch(_input, init) {
        signal = init?.signal;
        return new Promise(() => undefined);
      },
    });
    const sending = send(SUBMISSION, {
      pictures: [{ contentType: 'image/png', bytes: PNG }],
      attachments: [],
    });
    clock.advance(SEND_DEADLINE_MS);
    expect(await sending).toBe('later');
    expect(signal?.aborted).toBe(true);
  });

  test('sends the report, its pictures and its attachments without cookies', async () => {
    const requests: RequestInit[] = [];
    const { send } = sender({
      fetch(_input, init) {
        requests.push(init ?? {});
        return Promise.resolve(new Response(null, { status: 201 }));
      },
    });
    expect(
      await send(SUBMISSION, {
        pictures: [{ contentType: 'image/png', bytes: PNG }],
        attachments: [
          {
            name: 'froze.mp4',
            contentType: 'video/mp4',
            bytes: new Uint8Array([1, 2, 3]),
          },
        ],
      })
    ).toBe('sent');
    const request = requests[0];
    const form = request?.body;
    if (!(form instanceof FormData))
      throw new Error('the report was not sent as form data');
    expect(request?.credentials).toBe('omit');
    const report = form.get('report');
    if (typeof report !== 'string')
      throw new Error('the report was not sent as text');
    expect(JSON.parse(report)).toEqual(SUBMISSION);
    expect(form.getAll('screenshot')).toHaveLength(1);
    const [attachment] = form.getAll('attachment');
    if (!(attachment instanceof File))
      throw new Error('the attachment was not sent as a file');
    expect(attachment.name).toBe('froze.mp4');
    expect(attachment.type).toBe('video/mp4');
  });
});

describe('sending who sends a bug report', () => {
  test('carries the person’s sign-in so a trusted person gets a higher daily limit', async () => {
    const requests: RequestInit[] = [];
    const { send } = sender({
      fetch(_input, init) {
        requests.push(init ?? {});
        return Promise.resolve(new Response(null, { status: 201 }));
      },
    });
    const unregister = registerFeedbackCredentials(() => ({
      Authorization: 'Bearer token',
      'x-anon-id': 'device',
    }));
    try {
      expect(await send(SUBMISSION, NO_FILES)).toBe('sent');
    } finally {
      unregister();
    }
    expect(requests[0]?.headers).toEqual({
      Authorization: 'Bearer token',
      'x-anon-id': 'device',
    });
    expect(await send(SUBMISSION, NO_FILES)).toBe('sent');
    expect(requests[1]?.headers).toEqual({});
  });

  test('a sign-in that cannot be read still sends the bug report as a guest', async () => {
    const requests: RequestInit[] = [];
    const { send } = sender({
      fetch(_input, init) {
        requests.push(init ?? {});
        return Promise.resolve(new Response(null, { status: 201 }));
      },
    });
    const unregister = registerFeedbackCredentials(() => {
      throw new Error('storage locked');
    });
    try {
      expect(await send(SUBMISSION, NO_FILES)).toBe('sent');
    } finally {
      unregister();
    }
    expect(requests[0]?.headers).toEqual({});
  });
});

describe('the answer the team gives a bug report', () => {
  test.each([
    [201, 'sent'],
    [429, 'limit'],
    [400, 'failed'],
    [409, 'failed'],
    [413, 'failed'],
    [500, 'later'],
    [503, 'later'],
    [404, 'later'],
  ] as const)('an answer of %i means %s', async (status, outcome) => {
    const { send } = sender({
      fetch: () => Promise.resolve(new Response(null, { status })),
    });
    expect(await send(SUBMISSION, NO_FILES)).toBe(outcome);
  });

  test('a connection that breaks means later, never an error', async () => {
    const { send } = sender({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    expect(await send(SUBMISSION, NO_FILES)).toBe('later');
  });

  test.each([400, 409, 413, 415])(
    'an answer of %i means the bug report can never be sent as it is',
    async (status) => {
      const { send } = sender({
        fetch: () => Promise.resolve(new Response(null, { status })),
      });
      expect(await send(SUBMISSION, NO_FILES)).toBe('failed');
    }
  );

  test('a malformed app address still reaches bug reporting', () => {
    expect(bugReportEndpoint('https://api.example.com')).toBe(
      'https://api.example.com/api/bug-reports'
    );
    expect(bugReportEndpoint('not an address')).toBe('/api/bug-reports');
  });
});
