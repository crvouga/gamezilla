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
  const dropRefusal = (error: unknown): void => {
    if (isAutoplayBlockedError(error)) onBlocked();
  };
  try {
    void Promise.resolve(play()).catch(dropRefusal);
  } catch (error) {
    if (!isIgnorableAudioPlayError(error)) throw error;
    dropRefusal(error);
  }
}
