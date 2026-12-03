import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { nodeText } from '@libs/harness-ts/observations';
import { openAbout } from './app-settings';

export type LegalDocument = 'Privacy Policy' | 'Terms of Service';

export function legalDocumentName(name: string): LegalDocument {
  if (name === 'Privacy Policy' || name === 'Terms of Service') return name;
  throw new Error(`Unknown legal document: ${name}`);
}

const documentId = (name: LegalDocument) =>
  name === 'Privacy Policy' ? 'privacy' : 'terms';

export const openLegalDocument = scenarioAction({
  name: 'openLegalDocument',
  act: async (s, actorId: string, document: LegalDocument) => {
    await Promise.resolve(openAbout.act(s, actorId));
    const ui = await actorUi(s, actorId);
    await ui.get(`about-${documentId(document)}`).tap({ timeoutMs: 15_000 });
    await ui
      .get(`legal-${documentId(document)}`)
      .expect.visible({ timeoutMs: 15_000 });
  },
});

export function legalDocumentText(
  s: ProductHarness,
  actorId: string,
  document: LegalDocument
) {
  return nodeText(s, actorId, [`legal-${documentId(document)}`]);
}
