export function isAutoplayBlockedError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  return 'name' in error && error.name === 'NotAllowedError';
}

export function isReleasedSharedObjectError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const message =
    'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  return (
    message.includes('NativeSharedObjectNotFoundException') ||
    message.includes('Unable to find the native shared object')
  );
}

function isIgnorableAudioPlayError(error: unknown): boolean {
  return isAutoplayBlockedError(error) || isReleasedSharedObjectError(error);
}

export function playAudioOrIgnoreAutoplayBlock(
  play: () => void | Promise<void>,
  onBlocked: () => void = () => undefined
): void {
  try {
    const result = play();
    if (
      result !== undefined &&
      typeof (result as Promise<void>).then === 'function'
    ) {
      void (result as Promise<void>).catch((error: unknown) => {
        if (isIgnorableAudioPlayError(error)) {
          if (isAutoplayBlockedError(error)) onBlocked();
          return;
        }
        throw error;
      });
    }
  } catch (error) {
    if (isIgnorableAudioPlayError(error)) {
      if (isAutoplayBlockedError(error)) onBlocked();
      return;
    }
    throw error;
  }
}
