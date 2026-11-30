public protocol EpochClock: Sendable {
  func nowMilliseconds() -> Int64
}
