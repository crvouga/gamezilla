import type { RoleId } from './catalog';

export class UnknownRoleError extends Error {
  readonly role: RoleId;

  constructor(role: RoleId) {
    super(`unknown role: ${role}`);
    this.name = 'UnknownRoleError';
    this.role = role;
  }
}
