export type HarnessSyntheticUserDevices = {
  readonly has: (clientId: string) => boolean;
  readonly add: (clientId: string) => void;
};

export function createHarnessSyntheticUserDevices(): HarnessSyntheticUserDevices {
  const hosts = new Set<string>();
  return {
    has: (clientId) => hosts.has(clientId),
    add: (clientId) => {
      hosts.add(clientId);
    },
  };
}
