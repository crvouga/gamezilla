import Synchronization

public final class SettableEpochClock: EpochClock {
  public enum MoveError: Error, Equatable {
    case negativeDelta(Int64)
    case backwards(from: Int64, to: Int64)
    case overflow(from: Int64, delta: Int64)
  }

  private let current: Mutex<Int64>

  public init(startMilliseconds: Int64 = 0) {
    current = Mutex(startMilliseconds)
  }

  public func nowMilliseconds() -> Int64 {
    current.withLock { $0 }
  }

  public func advance(by milliseconds: Int64) throws(MoveError) {
    guard milliseconds >= 0 else { throw .negativeDelta(milliseconds) }
    try current.withLock { (now: inout Int64) throws(MoveError) in
      let (next, overflow) = now.addingReportingOverflow(milliseconds)
      guard !overflow else { throw .overflow(from: now, delta: milliseconds) }
      now = next
    }
  }

  public func set(to milliseconds: Int64) throws(MoveError) {
    try current.withLock { (now: inout Int64) throws(MoveError) in
      guard milliseconds >= now else {
        throw .backwards(from: now, to: milliseconds)
      }
      now = milliseconds
    }
  }
}
