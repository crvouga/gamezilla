import { fieldOf } from '@pkgs/auth-inhouse-server-ts/json-record';

export function stringFieldOf(body: unknown, field: string): string {
  const value = fieldOf(body, field);
  if (typeof value !== 'string') {
    throw new Error(`response lacks a string ${field}`);
  }
  return value;
}

export function sessionUserIdOf(body: unknown): string {
  return stringFieldOf(fieldOf(body, 'user'), 'id');
}
