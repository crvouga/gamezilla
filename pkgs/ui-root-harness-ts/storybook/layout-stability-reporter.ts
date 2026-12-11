import type {
  FullResult,
  Reporter,
  TestCase,
  TestResult,
} from '@playwright/test/reporter';
import { LAYOUT_STABILITY_ANNOTATION } from './layout-stability-annotation';

export default class LayoutStabilityReporter implements Reporter {
  private readonly unmeasured: string[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status !== 'passed') return;
    const measured = result.annotations.some(
      (annotation) => annotation.type === LAYOUT_STABILITY_ANNOTATION
    );
    if (!measured) this.unmeasured.push(test.titlePath().join(' > '));
  }

  async onEnd(result: FullResult): Promise<{ status: FullResult['status'] }> {
    if (this.unmeasured.length === 0) return { status: result.status };
    console.error(
      `Tests passed without measuring layout stability:\n  ${this.unmeasured.join('\n  ')}`
    );
    return { status: 'failed' };
  }

  printsToStdio(): boolean {
    return false;
  }
}
