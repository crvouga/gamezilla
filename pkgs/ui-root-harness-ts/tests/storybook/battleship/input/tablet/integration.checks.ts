import { test } from '@playwright/test';
import { defineInputChecks } from '../checks';
import { defineLockedInspectionChecks } from '../locked-checks';

const viewport = { width: 768, height: 1024 };
test.use({
  viewport,
  hasTouch: true,
  video: { mode: 'retain-on-failure', size: viewport },
  trace: 'retain-on-failure',
});

test.describe('tablet', () => {
  defineInputChecks();
  defineLockedInspectionChecks();
});
