export class SyncHttpServerError extends Error {
  override readonly name = 'SyncHttpServerError';
  readonly status: number;

  constructor(path: string, status: number, body: string) {
    super(`${path} failed (${status})${body.length > 0 ? `: ${body}` : ''}`);
    this.status = status;
  }
}
