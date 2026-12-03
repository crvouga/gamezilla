import { registerCrashHandler as addCrashHandler, crash } from './crash';
import type { CrashHandler } from './crash-handler';
import { ValidationError } from './validation-error';

export type AssertErrorMode = 'validation' | 'crash' | 'noop';

export class Assert {
  static validation(): Assert {
    return new Assert('validation');
  }

  static crash(): Assert {
    return new Assert('crash');
  }

  static noop(): Assert {
    return new Assert('noop');
  }

  static withErrorMode(errorMode: AssertErrorMode): Assert {
    return new Assert(errorMode);
  }

  static registerCrashHandler(handler: CrashHandler): () => void {
    return addCrashHandler(handler);
  }

  registerCrashHandler(handler: CrashHandler): () => void {
    return Assert.registerCrashHandler(handler);
  }

  private constructor(private readonly errorMode: AssertErrorMode = 'crash') {}

  isEnabled(): boolean {
    return this.errorMode !== 'noop';
  }

  ok(
    condition: boolean,
    message: string,
    context?: Record<string, unknown>
  ): asserts condition {
    switch (this.errorMode) {
      case 'noop': {
        return;
      }
      case 'validation': {
        if (!condition) {
          throw new ValidationError(message, context);
        }
        return;
      }
      default: {
        crash(condition, message, context);
      }
    }
  }

  fail(message: string, context?: Record<string, unknown>): never {
    this.ok(false, message, context);
  }

  enum<T extends string>(
    value: unknown,
    values: T[],
    message: string
  ): asserts value is T {
    this.string(value, message);
    for (const v of values) {
      if (v === value) return;
    }
    this.ok(false, message, { value, values });
  }

  array(
    value: unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts value is unknown[] {
    this.ok(Array.isArray(value), message, { ...context, value });
  }

  nonEmptyArray(
    value: unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts value is [unknown, ...unknown[]] {
    this.array(value, message);
    this.ok(value.length > 0, message, { ...context, value });
  }

  defined<T>(
    value: T | null | undefined,
    message: string,
    context?: Record<string, unknown>
  ): asserts value is T {
    this.ok(value !== undefined && value !== null, message, {
      ...context,
      value,
    });
  }

  equals(
    actual: unknown,
    expected: unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts actual is unknown {
    this.ok(actual === expected, message, { ...context, actual, expected });
  }

  field<O extends object, K extends PropertyKey>(
    value: O,
    field: K,
    message: string
  ): asserts value is O & Record<K, unknown> {
    this.ok(field in value, message, { value, field });
  }

  instanceOf<T>(
    value: unknown,
    ctor: new (...args: unknown[]) => T,
    message: string
  ): asserts value is T {
    this.ok(value instanceof ctor, message, { value, ctor: ctor.name });
  }

  record(
    value: unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts value is Record<string, unknown> {
    this.ok(
      value !== null && typeof value === 'object' && !Array.isArray(value),
      message,
      { ...context, value }
    );
  }

  string(
    value: unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts value is string {
    this.ok(typeof value === 'string', message, { ...context, value });
  }

  nonEmptyString(
    value: unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts value is string {
    this.string(value, message, context);
    this.ok(value.length > 0, message, { ...context, value });
  }

  number(value: unknown, message: string): asserts value is number {
    this.ok(typeof value === 'number', message, {
      value,
      type: typeof value,
    });
    this.ok(Number.isFinite(value), message, {
      value,
      isFinite: Number.isFinite(value),
    });
    this.ok(!Number.isNaN(value), message, {
      value,
      isNaN: Number.isNaN(value),
    });
  }

  integer(value: unknown, message: string): asserts value is number {
    this.number(value, message);
    this.ok(
      value >= Number.MIN_SAFE_INTEGER && value <= Number.MAX_SAFE_INTEGER,
      message,
      {
        value,
        min: Number.MIN_SAFE_INTEGER,
        max: Number.MAX_SAFE_INTEGER,
      }
    );
    this.ok(Number.isSafeInteger(value), message, {
      value,
      isSafeInteger: Number.isSafeInteger(value),
    });
  }

  nonNegative(value: unknown, message: string): asserts value is number {
    this.number(value, message);
    this.ok(value >= 0, message, {
      value,
      isNonNegative: value >= 0,
    });
  }

  nonNegativeInteger(value: unknown, message: string): asserts value is number {
    this.integer(value, message);
    this.nonNegative(value, message);
  }

  notThrows(
    fn: () => unknown,
    message: string,
    context?: Record<string, unknown>
  ): asserts fn is () => unknown {
    if (!this.isEnabled()) return;
    try {
      fn();
      return;
    } catch (error) {
      this.ok(false, message, { ...context, error });
    }
  }

  all<T extends U, U = unknown>(
    values: U[] | U,
    fn: (value: U) => asserts value is T extends U ? T : never
  ): asserts values is T[] {
    if (!this.isEnabled()) return;
    this.array(values, 'values must be an array');
    for (const value of values) {
      fn(value);
    }
  }

  fn<Args extends unknown[], Result>(
    checks: {
      fn: (...args: Args) => Result;
      pre?: (...args: Args) => void;
      post?: (returnValue: Result) => void;
    },
    message?: string,
    context?: Record<string, unknown>
  ): (...args: Args) => Result {
    if (!this.isEnabled()) return checks.fn;
    return (...args: Args) => {
      if (checks.pre) {
        this.notThrows(
          () => checks.pre?.(...args),
          message ?? 'Pre-check failed',
          context
        );
      }
      try {
        const returnValue = checks.fn(...args);
        if (checks.post) {
          this.notThrows(
            () => checks.post?.(returnValue),
            message ?? 'Post-check failed',
            context
          );
        }
        return returnValue;
      } catch (error) {
        this.ok(false, message ?? 'Function failed', { ...context, error });
      }
    };
  }
}
