export type RoomNamespace = {
  idFromName(name: string): object;
  get(id: object): {
    fetch: (request: Request) => Promise<Response>;
  };
};

export type ApiWorkerBindings = {
  SECRETS_ENV?: string;
  API_URL?: string;
  DATABASE_URL?: string;
  ROOM?: RoomNamespace;
  PUBSUB_HUB?: RoomNamespace;
};
