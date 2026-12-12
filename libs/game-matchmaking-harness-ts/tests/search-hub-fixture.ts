export function searchHub(shows: (id: string) => boolean) {
  const pressed: string[] = [];
  const ui = {
    get: (id: string) => ({
      wait: async () => {},
      attribute: async (name: string) =>
        name === 'data-stage' ? 'idle' : null,
      tap: async () => {
        pressed.push(id);
      },
      isVisible: async () =>
        id === 'multiplayer-screen' ||
        id.startsWith('multiplayer-time-control-') ||
        shows(id),
    }),
  };
  return { ui, pressed };
}
