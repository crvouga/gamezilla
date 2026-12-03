import ClockShared
import SwiftUI

@main
struct AppEntry: App {
  private let clock: any EpochClock = SystemEpochClock()

  var body: some Scene {
    WindowGroup {
      RootView()
        .environment(\.epochClock, clock)
    }
  }
}
