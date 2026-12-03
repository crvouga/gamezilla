import { expect } from 'bun:test';
import { Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import {
  legalDocumentName,
  legalDocumentText,
  openLegalDocument,
} from '@libs/runtime-harness-ts/legal-documents';

When(
  '{actor} opens the {string} from About in Settings',
  async (w, actor: Actor, name: string) => {
    await w.s.apply(openLegalDocument, actor, legalDocumentName(name));
  }
);

Then('{actor} can read the {string}', async (w, actor: Actor, name: string) => {
  const text = await w.s.read(
    legalDocumentText,
    actor,
    legalDocumentName(name)
  );
  expect(text).toContain(
    name === 'Privacy Policy'
      ? 'Information we use'
      : 'Paid membership and cancellation'
  );
  expect(text).toContain('Effective November 30, 2026');
  expect(text).toContain('Contact');
});
