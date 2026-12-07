import XCTest

final class OfflineStartupTests: XCTestCase {
    @MainActor
    func testCreateSpaceAndReopenWithUnreachableServer() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        let start = ProcessInfo.processInfo.systemUptime
        app.launch()
        let launched = ProcessInfo.processInfo.systemUptime
        let create = app.webViews.buttons["New space"].firstMatch
        let empty = app.webViews.staticTexts["No spaces yet"].firstMatch
        let createFound = create.waitForExistence(timeout: 10)
        let emptyFound = empty.waitForExistence(timeout: 10)
        let ready = ProcessInfo.processInfo.systemUptime - launched
        let cold = ProcessInfo.processInfo.systemUptime - start
        print("Seconds from cold launch to local lobby: \(cold)")
        print("Seconds from XCTest launch return to local lobby: \(ready)")
        if !createFound || !emptyFound {
            XCTFail(app.debugDescription)
            return
        }
        XCTAssertLessThan(ready, 8, app.debugDescription)
        create.tap()
        let detail = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'Back'")).firstMatch
        XCTAssertTrue(detail.waitForExistence(timeout: 10), app.debugDescription)
        detail.tap()
        let saved = app.webViews.staticTexts["Hosting 1 space"].firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 10), app.debugDescription)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(saved.waitForExistence(timeout: 10), app.debugDescription)
        app.terminate()
        app.launch()
        XCTAssertTrue(saved.waitForExistence(timeout: 10), app.debugDescription)
    }
}
