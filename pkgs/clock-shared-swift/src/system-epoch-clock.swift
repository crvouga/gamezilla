import Foundation

public struct SystemEpochClock: EpochClock {
  public init() {}

  public func nowMilliseconds() -> Int64 {
    Int64((Date().timeIntervalSince1970 * 1000).rounded(.down))
  }
}
