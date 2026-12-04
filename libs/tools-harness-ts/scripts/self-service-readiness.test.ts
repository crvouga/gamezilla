import { describe, expect, test } from 'bun:test';
import {
  CRITICAL_JOURNEYS,
  PRODUCT_CATALOG,
  scenarioTitles,
  validateReadiness,
} from '../goal/self-service-readiness';

const JOURNEYS = `Feature: Critical journeys
  Rule: They work
    Scenario: The app opens
      Then it opens
`;

function inputs(files: Record<string, string>) {
  return {
    read: (path: string) => files[path] ?? null,
  };
}

const VALID = {
  [CRITICAL_JOURNEYS]: JOURNEYS,
  [PRODUCT_CATALOG]: 'msgid "Try again"\nmsgstr ""\n',
};

describe('self-service readiness gate', () => {
  test('valid critical journeys and self-service copy pass', () => {
    expect(validateReadiness(inputs(VALID))).toEqual([]);
  });

  test('missing or empty critical journeys fail', () => {
    expect(validateReadiness(inputs({ [PRODUCT_CATALOG]: '' }))).toEqual([
      `${CRITICAL_JOURNEYS} has no scenarios`,
    ]);
  });
});

describe('product copy and legal contact', () => {
  test('product copy that sends a person to support fails', () => {
    const files = {
      ...VALID,
      [PRODUCT_CATALOG]: 'msgid "Something broke. Contact support."\n',
    };
    expect(validateReadiness(inputs(files))).toEqual([
      'product copy depends on a support desk: msgid "Something broke. Contact support."',
    ]);
  });

  // regression: readiness-legal-rights-contact
  test('the published privacy notice can identify the contact for international transfer safeguards', () => {
    const files = {
      ...VALID,
      [PRODUCT_CATALOG]: `#: libs/app-root-client-ts/src/privacy-policy.tsx
msgid "Providers may process information outside your country. Where applicable law requires safeguards for international transfers, we use the safeguards that law requires. Contact us to ask about the providers or safeguards relevant to your information."
msgstr "Providers may process information outside your country. Where applicable law requires safeguards for international transfers, we use the safeguards that law requires. Contact us to ask about the providers or safeguards relevant to your information."`,
    };
    expect(validateReadiness(inputs(files))).toEqual([]);
  });

  test('only exclusively legal references allow contact about rights; support referrals still fail there', () => {
    const privacy = 'libs/app-root-client-ts/src/privacy-policy.tsx';
    const terms = 'libs/app-root-client-ts/src/terms-of-service.tsx';
    const product = 'libs/app-root-client-ts/src/settings.tsx';
    const plainContact = 'msgid "Contact us."';
    const staffedSupport = 'msgstr "Contact our support team."';
    const catalog = [
      `#: ${privacy}:4
#: ${terms}:9
msgid "Contact us about a legal right."
${staffedSupport}`,
      `#: ${terms} ${product}
${plainContact}
msgstr ""`,
      `#: ${privacy}
#: ${product}
${plainContact}
msgstr ""`,
      `#: ${terms}
msgid "Contact us about rights."
msgstr ""`,
      `${plainContact}
msgstr ""`,
    ].join('\n\n');
    const errors = validateReadiness(
      inputs({ ...VALID, [PRODUCT_CATALOG]: catalog })
    );
    expect(errors).toEqual(
      [staffedSupport, plainContact, plainContact, plainContact].map(
        (line) => `product copy depends on a support desk: ${line}`
      )
    );
  });

  test('scenario titles are read from the journeys feature', () => {
    expect(scenarioTitles(JOURNEYS)).toEqual(['The app opens']);
  });
});
