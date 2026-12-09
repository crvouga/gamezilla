export type SpacesErrorCode =
  | 'SPACE_NOT_FOUND'
  | 'SPACE_STOPPED'
  /** Legacy name of `SPACE_STOPPED`; older clients may still send or read it. */
  | 'SPACE_ENDED'
  | 'SPACE_FORBIDDEN'
  | 'SPACE_HOST_ALREADY_MEMBER'
  | 'SPACE_VISIBILITY_DENIED'
  | 'SPACE_INVALID_INPUT';

export class SpacesError extends Error {
  readonly code: SpacesErrorCode;

  constructor(code: SpacesErrorCode, message: string) {
    super(message);
    this.name = 'SpacesError';
    this.code = code;
  }
}

export function isSpacesError(error: unknown): error is SpacesError {
  return error instanceof SpacesError;
}
