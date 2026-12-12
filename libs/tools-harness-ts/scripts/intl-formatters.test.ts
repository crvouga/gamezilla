import { expect, test } from 'bun:test';
import {
  INTL_FORMATTER_HELPER,
  intlFormatterViolations,
} from './intl-formatters';

const file = (text: string, path = 'libs/x-client-ts/src/view.tsx') => [
  { path, text },
];

test('a formatter built inside a component or callback is refused', () => {
  const violations = intlFormatterViolations(
    file(
      [
        'function Row(props) {',
        "  const label = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });",
        '  return label.format(props.at);',
        '}',
        'const rows = items.map((item) => Intl.NumberFormat(locale).format(item));',
      ].join('\n')
    )
  );
  expect(violations).toHaveLength(2);
  expect(violations[0]).toStartWith('libs/x-client-ts/src/view.tsx:2:');
  expect(violations[0]).toContain('@pkgs/intl-format-client-ts/intl-format');
  expect(violations[1]).toContain('Intl.NumberFormat');
});

test('methods, class fields and globalThis.Intl are refused too', () => {
  const text = [
    'class Clock {',
    "  readonly format = new Intl.DateTimeFormat('en');",
    "  label() { return new globalThis.Intl.Collator('en'); }",
    '}',
  ].join('\n');
  expect(intlFormatterViolations(file(text))).toHaveLength(2);
});

test('a module-scope formatter and the helper itself are accepted', () => {
  expect(
    intlFormatterViolations(
      file(
        "const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' });\nclass A { static readonly f = new Intl.Collator('en'); }"
      )
    )
  ).toEqual([]);
  expect(
    intlFormatterViolations(
      file(
        'export const f = (l) => new Intl.NumberFormat(l);',
        INTL_FORMATTER_HELPER
      )
    )
  ).toEqual([]);
});

test('types and non-formatter members of Intl are not constructions', () => {
  expect(
    intlFormatterViolations(
      file(
        'function f(x: Intl.DateTimeFormat): string[] { return Intl.getCanonicalLocales(x.resolvedOptions().locale); }'
      )
    )
  ).toEqual([]);
});

test('an exception silences its file and is reported once it goes stale', () => {
  const exceptions = [{ path: 'libs/x-client-ts/src/view.tsx', reason: 'r' }];
  expect(
    intlFormatterViolations(
      file('const f = () => new Intl.Collator("en");'),
      exceptions
    )
  ).toEqual([]);
  const stale = intlFormatterViolations(
    file('const label = "Intl";'),
    exceptions
  );
  expect(stale).toHaveLength(1);
  expect(stale[0]).toContain('stale Intl formatter exception');
});
