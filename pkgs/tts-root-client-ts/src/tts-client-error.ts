export class TtsClientError extends Error {
  readonly __ttsClientError = true as const;

  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'TtsClientError';
  }
}
