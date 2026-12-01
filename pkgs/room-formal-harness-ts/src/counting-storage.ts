import { FaultyRoomStorage } from './faulty-room-storage';

export class CountingStorage extends FaultyRoomStorage {
  readonly calls = new Map<string, number>();
  loadLimits: (number | undefined)[] = [];

  private count(name: string): void {
    this.calls.set(name, (this.calls.get(name) ?? 0) + 1);
  }

  reset(): void {
    this.calls.clear();
    this.loadLimits = [];
  }

  callsTo(name: string): number {
    return this.calls.get(name) ?? 0;
  }

  override commitCommand(
    ...args: Parameters<FaultyRoomStorage['commitCommand']>
  ): ReturnType<FaultyRoomStorage['commitCommand']> {
    this.count('commitCommand');
    return super.commitCommand(...args);
  }

  override getDedupOutcome(
    ...args: Parameters<FaultyRoomStorage['getDedupOutcome']>
  ): ReturnType<FaultyRoomStorage['getDedupOutcome']> {
    this.count('getDedupOutcome');
    return super.getDedupOutcome(...args);
  }

  override putDedupOutcome(
    ...args: Parameters<FaultyRoomStorage['putDedupOutcome']>
  ): ReturnType<FaultyRoomStorage['putDedupOutcome']> {
    this.count('putDedupOutcome');
    return super.putDedupOutcome(...args);
  }

  override getLastSeq(
    ...args: Parameters<FaultyRoomStorage['getLastSeq']>
  ): ReturnType<FaultyRoomStorage['getLastSeq']> {
    this.count('getLastSeq');
    return super.getLastSeq(...args);
  }

  override loadEventsAfter(
    ...args: Parameters<FaultyRoomStorage['loadEventsAfter']>
  ): ReturnType<FaultyRoomStorage['loadEventsAfter']> {
    this.count('loadEventsAfter');
    this.loadLimits.push(args[2]);
    return super.loadEventsAfter(...args);
  }
}
