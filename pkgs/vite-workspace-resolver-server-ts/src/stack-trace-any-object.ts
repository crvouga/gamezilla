type PrepareStackTrace = NonNullable<ErrorConstructor['prepareStackTrace']>;

const nativeIsError: unknown = Reflect.get(Error, 'isError');

/** Marks the hook this module installed, so a repeat call can recognise it. */
const INSTALLED_HOOK = Symbol('allowStackTracesOnAnyObject');

function isErrorObject(value: unknown): boolean {
  if (typeof nativeIsError !== 'function') return true;
  return Boolean(Reflect.apply(nativeIsError, undefined, [value]));
}

function formatStack(target: unknown, trace: readonly NodeJS.CallSite[]) {
  return [String(target), ...trace.map((frame) => `    at ${frame}`)].join(
    '\n'
  );
}

function isInstalledHook(hook: PrepareStackTrace): boolean {
  return Reflect.get(hook, INSTALLED_HOOK) === true;
}

function anyObjectHook(builtIn: PrepareStackTrace): PrepareStackTrace {
  function prepareAnyStackTrace(
    target: Error,
    trace: NodeJS.CallSite[]
  ): unknown {
    if (isErrorObject(target)) return builtIn(target, trace);
    return formatStack(target, trace);
  }
  return Object.assign(prepareAnyStackTrace, {
    [INSTALLED_HOOK]: true,
  }) satisfies PrepareStackTrace;
}

export function allowStackTracesOnAnyObject(): void {
  const builtIn = Error.prepareStackTrace;
  if (builtIn === undefined || isInstalledHook(builtIn)) return;
  Error.prepareStackTrace = anyObjectHook(builtIn);
}
