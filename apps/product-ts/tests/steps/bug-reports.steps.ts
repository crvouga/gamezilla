// @io-wall-ok

import { expect } from 'bun:test';
import { Then } from './define';

Then('the team can receive bug reports in this environment', async (w) => {
  const response = await w.http.fetch(
    `${w.origins.api}/api/bug-reports/health`
  );
  const answer = { status: response.status, body: await response.text() };
  expect(answer).toEqual({ status: 200, body: '{"receiving":true}' });
});
