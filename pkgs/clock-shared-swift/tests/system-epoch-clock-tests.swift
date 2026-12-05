import ClockShared
import Foundation
import Testing

@Test func readsWallTimeInEpochMilliseconds() {
  let clock: any EpochClock = SystemEpochClock()
  let before = Date().timeIntervalSince1970
  let milliseconds = clock.nowMilliseconds()
  let after = Date().timeIntervalSince1970

  #expect(milliseconds >= Int64((min(before, after) * 1000).rounded(.down)))
  #expect(milliseconds <= Int64((max(before, after) * 1000).rounded(.down)))
}
