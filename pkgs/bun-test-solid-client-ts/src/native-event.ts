type NativeEventSlot = { ctor: typeof Event | undefined };

function createNativeEventSlot(): NativeEventSlot {
  return { ctor: undefined };
}

const remembered = createNativeEventSlot();

export function rememberNativeEvent(
  ctor: typeof Event | undefined
): typeof Event | undefined {
  const previous = remembered.ctor;
  remembered.ctor = ctor;
  return previous;
}

export function eventConstructor(
  view: Window | { readonly Event: typeof Event }
): typeof Event {
  if (remembered.ctor !== undefined) return remembered.ctor;
  if ('Event' in view) return view.Event;
  throw new TypeError('eventConstructor needs a view that provides Event');
}
