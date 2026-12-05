import UIKit
import XCTest

final class RootViewAssetsTests: XCTestCase {
  @MainActor
  func testRootViewColorsAreAvailable() {
    for name in ["table-background", "table-surface", "table-surface-elevated", "table-text"] {
      XCTAssertNotNil(UIColor(named: name), "Missing color asset: \(name)")
    }
  }

  @MainActor
  func testBrandMarkIsAvailable() {
    XCTAssertNotNil(UIImage(named: "brand-mark"))
  }
}
