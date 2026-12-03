import type { LlmProvider } from '@pkgs/llm-root-shared-ts/llm-provider';
import { LlmProviderError } from '@pkgs/llm-root-shared-ts/llm-provider';
import type {
  LlmStructuredRequest,
  LlmStructuredResult,
} from '@pkgs/llm-root-shared-ts/llm-types';

export type InMemoryLlmProviderOptions = {
  readonly id?: string;
  readonly responses?: ReadonlyMap<string, LlmStructuredResult>;
  readonly defaultJson?: Readonly<Record<string, unknown>>;
};

export class InMemoryLlmProvider implements LlmProvider {
  readonly id: string;
  callCount = 0;
  lastRequest: LlmStructuredRequest | null = null;
  private failNextError: Error | null = null;
  private readonly responses: Map<string, LlmStructuredResult>;
  private readonly defaultJson: Readonly<Record<string, unknown>>;

  constructor(options: InMemoryLlmProviderOptions = {}) {
    this.id = options.id ?? 'in-memory';
    this.responses = new Map(options.responses ?? []);
    this.defaultJson = options.defaultJson ?? { ok: true };
  }

  failNext(
    error: Error = new LlmProviderError('in-memory fail', this.id)
  ): void {
    this.failNextError = error;
  }

  setResponse(fingerprint: string, result: LlmStructuredResult): void {
    this.responses.set(fingerprint, result);
  }

  static fingerprint(request: LlmStructuredRequest): string {
    return `${request.model}|${request.schemaVersion}|${JSON.stringify(request.input)}`;
  }

  async structured(input: LlmStructuredRequest): Promise<LlmStructuredResult> {
    this.callCount += 1;
    this.lastRequest = input;
    if (this.failNextError !== null) {
      const err = this.failNextError;
      this.failNextError = null;
      throw err;
    }
    const key = InMemoryLlmProvider.fingerprint(input);
    const scripted = this.responses.get(key);
    if (scripted !== undefined) return scripted;
    return { json: this.defaultJson };
  }
}
