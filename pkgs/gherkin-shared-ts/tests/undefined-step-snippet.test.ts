import { expect, test } from 'bun:test';
import { undefinedStepSnippet } from '@pkgs/gherkin-shared-ts/failure';

const PASTED_LITERAL = /^((?:\\[\s\S]|[^'\\])*)',/;

function pastedText(snippet: string): string | null {
  const start = snippet.indexOf("('");
  if (start < 0) return null;
  const literal = PASTED_LITERAL.exec(snippet.slice(start + 2));
  if (literal === null) return null;
  return (literal[1] ?? '').replace(/\\([\s\S])/g, '$1');
}

// regression: undefined-step-snippet-backslash
test('a pasted snippet registers exactly the undefined step text', () => {
  for (const text of [
    'a person opens the app',
    "the person's profile",
    'a path like C:\\Users\\x',
    'a trailing backslash \\',
    "both \\' kinds",
  ]) {
    const snippet = undefinedStepSnippet('Given', text);
    expect(snippet.startsWith('Given(')).toBe(true);
    expect(pastedText(snippet)).toBe(text);
  }
});
