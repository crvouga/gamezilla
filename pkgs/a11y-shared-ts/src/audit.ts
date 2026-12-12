import type { ActFailure, ActRule } from './act-rule';
import {
  ariaHiddenNotFocusable,
  requiredContext,
  requiredOwned,
  requiredStates,
  validRole,
} from './aria-rules';
import { describeControl } from './controls';
import { treeOrder } from './focus';
import {
  buttonName,
  formFieldName,
  imageName,
  labelInName,
  linkName,
  menuitemName,
} from './name-rules';
import { withStableStyles } from './visibility';

export const ACT_RULES: readonly ActRule[] = [
  buttonName,
  linkName,
  formFieldName,
  menuitemName,
  imageName,
  labelInName,
  validRole,
  requiredOwned,
  requiredContext,
  requiredStates,
  ariaHiddenNotFocusable,
];

export function auditTree(
  root: Element,
  rules: readonly ActRule[] = ACT_RULES
): ActFailure[] {
  return withStableStyles(() => failuresIn(root, rules));
}

function failuresIn(root: Element, rules: readonly ActRule[]): ActFailure[] {
  const failures: ActFailure[] = [];
  for (const element of treeOrder(root)) {
    for (const rule of rules) {
      if (!rule.applicable(element) || rule.passes(element)) continue;
      failures.push({
        rule: rule.id,
        title: rule.title,
        wcag: rule.wcag,
        target: describeControl(element),
      });
    }
  }
  return failures;
}

export function formatFailure(failure: ActFailure): string {
  return `${failure.rule} ${failure.title} (WCAG ${failure.wcag.join(', ')}): ${failure.target}`;
}
