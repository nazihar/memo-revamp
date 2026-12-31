import XCTest

/// Starts the app with made-up data and finds things by the words on the screen.
@MainActor
class Journey: XCTestCase {
    var app: XCUIApplication!

    override func setUp() async throws {
        continueAfterFailure = false
        app = XCUIApplication()
        XCUIDevice.shared.orientation = tablet ? .landscapeLeft : .portrait
    }

    var tablet: Bool { UIDevice.current.userInterfaceIdiom == .pad }

    func launch(_ start: String? = "signedIn", scenario: String = "normal", biometrics: String = "face", more: [String] = []) {
        app.launchArguments = ["-scenario", scenario, "-biometrics", biometrics, "-AppleLanguages", "(en)", "-AppleLocale", "en_US"] + more
        if let start { app.launchArguments += ["-start", start] }
        app.launch()
    }

    /// The first element with these words, whatever its kind.
    func text(_ words: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }

    func button(_ words: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", words)).firstMatch
    }

    func see(_ words: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(text(words).waitForExistence(timeout: 10), "not on the screen: \(words)", file: file, line: line)
    }

    func press(_ words: String, file: StaticString = #filePath, line: UInt = #line) {
        let button = button(words)
        XCTAssertTrue(button.waitForExistence(timeout: 10), "no button: \(words)", file: file, line: line)
        button.tap()
    }

    func open(_ subject: String) {
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", subject)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10), "no memo: \(subject)")
        // With the largest text a row can start under the tabs.
        for _ in 0 ..< 5 where row.frame.midY > app.frame.height * 0.8 { app.scrollViews.firstMatch.swipeUp() }
        row.tap()
    }

    func type(_ words: String, into field: String) {
        // A field that grows with its text is a text view to the system.
        let any = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND (elementType == %d OR elementType == %d)", field, XCUIElement.ElementType.textField.rawValue, XCUIElement.ElementType.textView.rawValue)).firstMatch
        XCTAssertTrue(any.waitForExistence(timeout: 10), "no field: \(field)")
        any.tap()
        any.typeText(words)
        settle()
    }

    /// Waits until the keyboard has come up and what it pushes has stopped moving; a press before that lands beside the
    /// button. A simulator with the Mac's keyboard connected can show its own only after the first letters.
    func settle() {
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 3)
        var before = CGRect.null
        let still = NSPredicate { [app] _, _ in
            MainActor.assumeIsolated {
                let now = app!.buttons.allElementsBoundByIndex.last { $0.exists }?.frame ?? .zero
                defer { before = now }
                return now == before
            }
        }
        _ = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: still, object: nil)], timeout: 5)
    }

    /// The button on the sheet, where the page behind has one with the same words.
    func pressOnSheet(_ words: String, file: StaticString = #filePath, line: UInt = #line) {
        let button = app.buttons.matching(NSPredicate(format: "label == %@", words)).allElementsBoundByIndex.last { $0.isHittable }
        XCTAssertNotNil(button, "no button on the sheet: \(words)", file: file, line: line)
        button?.tap()
    }

    /// Keeps a picture with the results, to compare with the boards.
    func picture(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = "\(tablet ? "ipad" : "iphone")-\(name)"
        picture.lifetime = .keepAlways
        add(picture)
    }
}
