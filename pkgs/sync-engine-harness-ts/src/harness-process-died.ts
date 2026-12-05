export class HarnessProcessDied extends Error {
  constructor(clientId: string) {
    super(`harness: client ${clientId} process died at a durable boundary`);
    this.name = 'HarnessProcessDied';
  }
}
