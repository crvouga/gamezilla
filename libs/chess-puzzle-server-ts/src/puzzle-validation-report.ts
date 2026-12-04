import { validatePuzzleRecord } from '@libs/chess-puzzle-shared-ts/puzzle-records';
import type { PuzzleRejectionReason } from '@libs/chess-puzzle-shared-ts/puzzle-validation';

export type PuzzleValidationFailureReason =
  | PuzzleRejectionReason
  | 'duplicatePosition';

export type PuzzleValidationFailure = {
  readonly source: string;
  readonly id: string;
  readonly reason: PuzzleValidationFailureReason;
  readonly detail: string;
};

export type PuzzleValidationSummary = {
  readonly checked: number;
  readonly valid: number;
  readonly invalid: number;
  readonly byReason: Readonly<Record<PuzzleValidationFailureReason, number>>;
  readonly samples: readonly PuzzleValidationFailure[];
};

const DEFAULT_MAX_SAMPLES = 20;

export class PuzzleValidationReport {
  readonly #maxSamples: number;
  readonly #positionKeys = new Map<string, string>();
  readonly #byReason: Record<PuzzleValidationFailureReason, number> = {
    missingField: 0,
    invalidFen: 0,
    malformedMove: 0,
    tooShort: 0,
    illegalMove: 0,
    oddLength: 0,
    invalidNumber: 0,
    duplicatePosition: 0,
  };
  readonly #samples: PuzzleValidationFailure[] = [];
  #checked = 0;
  #valid = 0;

  constructor(maxSamples: number = DEFAULT_MAX_SAMPLES) {
    this.#maxSamples = maxSamples;
  }

  add(source: string, record: Readonly<Record<string, unknown>>): void {
    this.#checked += 1;
    const result = validatePuzzleRecord(record);
    if (!result.ok) {
      const { id, reason, detail } = result;
      this.#fail({ source, id, reason, detail });
      return;
    }
    const { id } = result.puzzle;
    const positionKey = `${source}\u0000${result.puzzle.positionKey}`;
    const firstId = this.#positionKeys.get(positionKey);
    if (firstId !== undefined && firstId !== id) {
      this.#fail({
        source,
        id,
        reason: 'duplicatePosition',
        detail: `same position + solution as ${firstId}`,
      });
      return;
    }
    this.#positionKeys.set(positionKey, id);
    this.#valid += 1;
  }

  get failed(): boolean {
    return this.#checked !== this.#valid;
  }

  summary(): PuzzleValidationSummary {
    return {
      checked: this.#checked,
      valid: this.#valid,
      invalid: this.#checked - this.#valid,
      byReason: { ...this.#byReason },
      samples: [...this.#samples],
    };
  }

  #fail(failure: PuzzleValidationFailure): void {
    this.#byReason[failure.reason] += 1;
    if (this.#samples.length < this.#maxSamples) this.#samples.push(failure);
  }
}
