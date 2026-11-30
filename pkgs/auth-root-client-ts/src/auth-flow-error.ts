import type { AuthErrorCode } from '@pkgs/auth-root-shared-ts/auth-error-code';

export class AuthFlowError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode) {
    super(`auth: ${code}`);
    this.name = 'AuthFlowError';
    this.code = code;
  }
}
