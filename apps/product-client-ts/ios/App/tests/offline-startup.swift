import XCTest

final class OfflineStartupTests: XCTestCase {
    @MainActor
    func testCreateSpaceAndReopenWithUnreachableServer() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        let coldStart = ProcessInfo.processInfo.systemUptime
        app.launch()
        let coldLaunched = ProcessInfo.processInfo.systemUptime
        let create = app.webViews.buttons["New space"].firstMatch
        XCTAssertTrue(create.waitForExistence(timeout: 25), app.debugDescription)
        let empty = app.webViews.staticTexts["No spaces yet"].firstMatch
        XCTAssertTrue(empty.waitForExistence(timeout: 10), app.debugDescription)
        let coldTotal = ProcessInfo.processInfo.systemUptime - coldStart
        let coldAfterLaunch = ProcessInfo.processInfo.systemUptime - coldLaunched
        print("Seconds from cold launch to local lobby: \(coldTotal)")
        print("Seconds from XCTest launch return to local lobby: \(coldAfterLaunch)")
        XCTAssertLessThan(coldAfterLaunch, 20, app.debugDescription)
        create.tap()
        let detail = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] 'Back'")).firstMatch
        XCTAssertTrue(detail.waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertGreaterThan(detail.frame.minY, 20, "SpaceBar Back button must clear the iOS status bar safe area: \(app.debugDescription)")
        detail.tap()
        let saved = app.webViews.staticTexts["Hosting 1 space"].firstMatch
        XCTAssertTrue(saved.waitForExistence(timeout: 15), app.debugDescription)
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(saved.waitForExistence(timeout: 15), app.debugDescription)
        app.terminate()
        let warmStart = ProcessInfo.processInfo.systemUptime
        app.launch()
        let warmLaunched = ProcessInfo.processInfo.systemUptime
        XCTAssertTrue(saved.waitForExistence(timeout: 25), app.debugDescription)
        let warmTotal = ProcessInfo.processInfo.systemUptime - warmStart
        let warmAfterLaunch = ProcessInfo.processInfo.systemUptime - warmLaunched
        print("Seconds from warm relaunch to persisted lobby: \(warmTotal)")
        print("Seconds from warm XCTest launch return to persisted lobby: \(warmAfterLaunch)")
        XCTAssertLessThan(warmAfterLaunch, 20, app.debugDescription)
    }
}
