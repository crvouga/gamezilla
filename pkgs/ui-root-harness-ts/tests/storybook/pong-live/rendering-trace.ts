import type { CDPSession, Page } from '@playwright/test';

const MAX_TRACE_READS = 100000;

async function readTrace(cdp: CDPSession): Promise<string> {
  const completed = new Promise<{ stream?: string }>((resolve) => {
    cdp.once('Tracing.tracingComplete', resolve);
  });
  await cdp.send('Tracing.end');
  const { stream } = await completed;
  if (!stream) throw new Error('Renderer trace did not provide a stream');
  const chunks: string[] = [];
  try {
    for (let read = 0; read < MAX_TRACE_READS; read++) {
      const chunk = await cdp.send('IO.read', { handle: stream });
      chunks.push(
        chunk.base64Encoded
          ? Buffer.from(chunk.data, 'base64').toString('utf8')
          : chunk.data
      );
      if (chunk.eof) return chunks.join('');
    }
    throw new Error('Renderer trace did not end within the read limit');
  } finally {
    await cdp.send('IO.close', { handle: stream });
  }
}

export async function startRenderingTrace(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Tracing.start', {
    categories:
      'devtools.timeline,cc,disabled-by-default-devtools.timeline.invalidationTracking',
    transferMode: 'ReturnAsStream',
  });
  return async () => {
    try {
      return await readTrace(cdp);
    } finally {
      await cdp.detach();
    }
  };
}
