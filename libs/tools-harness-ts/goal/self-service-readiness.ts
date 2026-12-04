export const CRITICAL_JOURNEYS = 'specs/journeys/critical-journeys.feature';
export const PRODUCT_CATALOG = 'libs/app-root-shared-ts/locales/en/messages.po';

const SUPPORT_DEPENDENCY =
  /contact (?:our )?(?:support|the team)|contact us for (?:technical |customer )?support|email us|support@|help ?desk|open a ticket/i;
const CONTACT_US = /contact (?:our )?us/i;
const LEGAL_DOCUMENTS = new Set([
  'libs/app-root-client-ts/src/privacy-policy.tsx',
  'libs/app-root-client-ts/src/terms-of-service.tsx',
]);

export type ReadinessInputs = {
  readonly read: (path: string) => string | null;
};

export function scenarioTitles(feature: string): readonly string[] {
  return [...feature.matchAll(/^\s*Scenario(?: Outline)?:\s*(.+?)\s*$/gm)].map(
    (match) => match[1] ?? ''
  );
}

function supportDependencies(catalog: string): readonly string[] {
  const errors: string[] = [];
  let references: string[] = [];
  let legalOnly = false;
  for (const line of catalog.replace(/"\r?\n"/g, '').split(/\r?\n/)) {
    if (line.startsWith('#:')) {
      references.push(...line.slice(2).trim().split(/\s+/));
      continue;
    }
    if (line.startsWith('msgid ')) {
      legalOnly =
        references.length > 0 &&
        references.every((path) =>
          LEGAL_DOCUMENTS.has(path.replace(/:\d+$/, ''))
        );
      references = [];
    }
    if (!/^msg(?:id(?:_plural)?|str(?:\[\d+\])?) /.test(line)) continue;
    if (SUPPORT_DEPENDENCY.test(line) || (!legalOnly && CONTACT_US.test(line)))
      errors.push(line);
  }
  return errors;
}

export function validateReadiness(inputs: ReadinessInputs): readonly string[] {
  const journeys = inputs.read(CRITICAL_JOURNEYS);
  const journeyErrors =
    journeys === null || scenarioTitles(journeys).length === 0
      ? [`${CRITICAL_JOURNEYS} has no scenarios`]
      : [];
  return [
    ...journeyErrors,
    ...supportDependencies(inputs.read(PRODUCT_CATALOG) ?? '').map(
      (line) => `product copy depends on a support desk: ${line}`
    ),
  ];
}
