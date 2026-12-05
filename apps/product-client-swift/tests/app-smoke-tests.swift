import XCTest

final class AppSmokeTests: XCTestCase {
  override func setUp() {
    continueAfterFailure = false
  }

  @MainActor
  func testLaunchShowsTheRootView() {
    let app = XCUIApplication()
    app.launch()

    XCTAssertEqual(app.state, .runningForeground)
    XCTAssertTrue(app.otherElements[AccessibilityID.root].waitForExistence(timeout: 30))
    let title = app.staticTexts[AccessibilityID.title]
    XCTAssertTrue(title.exists)
    XCTAssertEqual(title.label, ProductIdentity.displayName)
    let screenshot = XCTAttachment(screenshot: app.screenshot())
    screenshot.name = "native-root"
    screenshot.lifetime = .keepAlways
    add(screenshot)
  }
}
