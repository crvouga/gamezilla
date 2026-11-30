import { createSignal } from 'solid-js';

export function useFriendRequestDecision() {
  const [pending, setPending] = createSignal(false);
  let inFlight = false;
  const run = async (operation: () => Promise<void>): Promise<void> => {
    if (inFlight)
      throw new Error('A friend request answer is already pending.');
    inFlight = true;
    setPending(true);
    try {
      await operation();
    } finally {
      inFlight = false;
      setPending(false);
    }
  };
  return { pending, run };
}
