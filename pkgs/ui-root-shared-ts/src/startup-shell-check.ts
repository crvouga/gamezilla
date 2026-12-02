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
  if (surface === 'product') {
    const shell =
      /<div\b[^>]*\bdata-startup-shell\b[^>]*>([\s\S]*?)<\/div>/i.exec(html);
    if (shell === null) {
      issues.push('the opening document has no startup shell');
    } else {
      const body = (shell[1] ?? '').trim();
      const name = /^<h1 class="startup-shell-name">([^<]*)<\/h1>$/.exec(body);
      if (name === null || (name[1] ?? '').trim() === '') {
        issues.push(
          'the opening document draws content other than the product name'
        );
      }
    }
  } else {
    const step = `${ACTIVITY_REVOLUTION_MS}ms steps(${ACTIVITY_PETALS}, end)`;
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
