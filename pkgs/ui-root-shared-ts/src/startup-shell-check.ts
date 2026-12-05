import {
  ACTIVITY_PETALS,
  ACTIVITY_REVOLUTION_MS,
  activityIndicatorMarkup,
} from './activity-indicator';
import { COLOR_PALETTES } from './color-palette';
import { COLOR_TOKEN_NAMES, colorValue } from './document-palette';

const COLOR =
  /#[0-9a-fA-F]{3,8}\b|color-mix\((?:[^()]|\([^()]*\))*\)|(?:rgba?|hsla?|oklch)\([^)]*\)/g;

const INDICATOR_SIZE = 40;

function activityStep(): string {
  return `${ACTIVITY_REVOLUTION_MS}ms steps(${ACTIVITY_PETALS}, end)`;
}

function indicatorMatches(html: string, scope: string): boolean {
  return (
    scope.includes(activityIndicatorMarkup(INDICATOR_SIZE)) &&
    html.includes(activityStep())
  );
}

function productShellIssues(html: string): string[] {
  const start = html.search(/<div\b[^>]*\bdata-startup-shell\b[^>]*>/i);
  const end = html.indexOf('<div id="root">');
  if (start === -1 || end < start) {
    return ['the opening document has no startup shell'];
  }
  const body = html.slice(start, end);
  const issues: string[] = [];
  const name = /<h1 class="startup-shell-name">([^<]*)<\/h1>/.exec(body);
  if (name === null || (name[1] ?? '').trim() === '') {
    issues.push('the opening document does not show the product name');
  }
  if (!indicatorMatches(html, body)) {
    issues.push('the opening indicator differs from the design system');
  }
  return issues;
}

function harnessShellIssues(html: string): string[] {
  if (indicatorMatches(html, html)) return [];
  return ['the harness opening indicator differs from the design system'];
}

function colorIssues(html: string): string[] {
  const allowed = new Set([
    ...Object.values(COLOR_PALETTES.dark),
    ...Object.values(COLOR_PALETTES.light),
    ...COLOR_TOKEN_NAMES.map((name) => colorValue(name, 'dark')),
    ...COLOR_TOKEN_NAMES.map((name) => colorValue(name, 'light')),
  ]);
  return [...html.matchAll(COLOR)]
    .filter((match) => !allowed.has(match[0]))
    .map((match) => `${match[0]} is not a design-token color`);
}

export function startupShellIssues(
  html: string,
  surface: 'product' | 'harness'
): readonly string[] {
  const shellIssues =
    surface === 'product' ? productShellIssues(html) : harnessShellIssues(html);
  return [...shellIssues, ...colorIssues(html)];
}
