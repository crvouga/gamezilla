export class PostgresDbScope {
  readonly schema: string;

  constructor(schema: string) {
    const trimmed = schema.trim();
    if (trimmed.length === 0) {
      throw new Error('PostgresDbScope schema must be non-empty');
    }
    this.schema = trimmed;
  }
}

export function createPostgresDbScope(schema: string): PostgresDbScope {
  return new PostgresDbScope(schema);
}

export function quotePgIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}
