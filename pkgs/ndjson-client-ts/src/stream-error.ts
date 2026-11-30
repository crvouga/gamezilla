export class IndexedNdjsonStreamError extends Error {
  readonly status: number;
  readonly index: number;
  readonly kind: string | undefined;
  readonly context: Record<string, unknown> | undefined;

  constructor(args: {
    status: number;
    index: number;
    message: string;
    kind?: string;
    context?: Record<string, unknown>;
  }) {
    super(args.message);
    this.name = 'IndexedNdjsonStreamError';
    this.status = args.status;
    this.index = args.index;
    this.kind = args.kind;
    this.context = args.context;
  }
}
