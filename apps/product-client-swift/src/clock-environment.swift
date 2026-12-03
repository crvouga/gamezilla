import ClockShared
import SwiftUI

extension EnvironmentValues {
  @Entry var epochClock: any EpochClock = UninstalledEpochClock()
}

private struct UninstalledEpochClock: EpochClock {
  func nowMilliseconds() -> Int64 {
    preconditionFailure(
      "No EpochClock is installed; the composition root sets .environment(\\.epochClock, …)")
  }
}
