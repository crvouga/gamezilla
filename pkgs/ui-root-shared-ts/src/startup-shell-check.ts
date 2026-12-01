import {
  ACTIVITY_PETALS,
  ACTIVITY_REVOLUTION_MS,
  activityIndicatorMarkup,
} from './activity-indicator';
import { COLOR_PALETTE } from './color-palette';
import { COLOR_TOKEN_NAMES, colorValue } from './document-palette';

const COLOR =
  /#[0-9a-fA-F]{3,8}\b|color-mix\((?:[^()]|\([^()]*\))*\)|(?:rgba?|hsla?|oklch)\([^)]*\)/g;

export function startupShellIssues(
  html: string,
  surface: 'product' | 'harness'
): readonly string[] {
  const issues: string[] = [];
  const step = `${ACTIVITY_REVOLUTION_MS}ms steps(${ACTIVITY_PETALS}, end)`;
  if (surface === 'product') {
    const start = html.search(/<div\b[^>]*\bdata-startup-shell\b[^>]*>/i);
    const end = html.indexOf('<div id="root">');
    if (start === -1 || end < start) {
      issues.push('the opening document has no startup shell');
    } else {
      const body = html.slice(start, end);
      const name = /<h1 class="startup-shell-name">([^<]*)<\/h1>/.exec(body);
      if (name === null || (name[1] ?? '').trim() === '') {
        issues.push('the opening document does not show the product name');
      }
      if (!body.includes(activityIndicatorMarkup(40)) || !html.includes(step)) {
        issues.push('the opening indicator differs from the design system');
      }
    }
  } else {
    if (!html.includes(activityIndicatorMarkup(40)) || !html.includes(step)) {
      issues.push(
        'the harness opening indicator differs from the design system'
      );
    }
  }
  const allowed = new Set([
    ...Object.values(COLOR_PALETTE),
    ...COLOR_TOKEN_NAMES.map(colorValue),
  ]);
  for (const match of html.matchAll(COLOR)) {
    if (!allowed.has(match[0])) {
      issues.push(`${match[0]} is not a design-token color`);
    }
  }
  return issues;
}
